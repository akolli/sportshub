const express = require('express');
const compression = require('compression');
const path = require('path');

const {
  initFirestore,
  saveFeedSnapshot,
  getFeedSnapshot,
  getOrSeedCapAssets,
  getOrSeedLionsCapAssets
} = require('./lib/firestore');

// Pistons (NBA)
const {
  fetchTeamInfo, fetchScoreboard, fetchSchedule,
  fetchGameSummary, fetchStandings, fetchRosterAndStats
} = require('./lib/espn');
const { collectAndGetMarkets } = require('./lib/markets');
const { fetchPistonsNews, fetchPistonsVideos, fetchPistonsPodcasts, fetchPistonsSocials } = require('./lib/feeds');

// Lions (NFL)
const {
  fetchLionsTeamInfo, fetchLionsScoreboard, fetchLionsSchedule,
  fetchLionsGameSummary, fetchNflStandings, fetchLionsRosterAndStats
} = require('./lib/lionsEspn');
const { collectAndGetLionsMarkets } = require('./lib/lionsMarkets');
const { fetchLionsNews, fetchLionsVideos, fetchLionsPodcasts, fetchLionsSocials } = require('./lib/lionsFeeds');

// Manchester United (EPL / UCL / FA Cup)
const {
  fetchManUtdTeamInfo, fetchManUtdSchedule, fetchEplScoreboard,
  fetchManUtdMatchSummary, fetchEplStandings, fetchManUtdRosterAndStats,
  collectAndGetManUtdMarkets, fetchManUtdVideos, fetchManUtdPodcasts,
  fetchManUtdSocials, fetchManUtdNews, getOrSeedManUtdCap
} = require('./lib/manutd');

// India Men's Cricket & Sunrisers Hyderabad (IPL)
const {
  fetchCricketScorecard,
  fetchIndiaSchedule, fetchIndiaNews, fetchIndiaVideos, fetchIndiaSocials,
  fetchIndiaPodcasts, fetchIndiaMarkets, getOrSeedIndiaContracts,
  fetchSrhSchedule, fetchSrhNews, fetchSrhVideos, fetchSrhSocials,
  fetchSrhPodcasts, fetchSrhMarkets, getOrSeedSrhAssets
} = require('./lib/cricket');

// Golden State Warriors (NBA) & San Francisco 49ers (NFL)
const {
  WARRIORS_CFG, NINERS_CFG,
  collectAndGetWarriorsMarkets, fetchWarriorsNews, fetchWarriorsVideos, fetchWarriorsPodcasts, fetchWarriorsSocials, getOrSeedWarriorsCap,
  collectAndGetNinersMarkets, fetchNinersNews, fetchNinersVideos, fetchNinersPodcasts, fetchNinersSocials, getOrSeedNinersCap
} = require('./lib/bayArea');

// Live Journalist & Beat-Writer Wire
const { fetchTeamBeatWire } = require('./lib/beatWire');

// Dynamic Multi-League Catalog & Generic Team Engine (10 leagues, 200+ teams)
const {
  DEFAULT_TEAM_KEYS,
  getCatalog,
  resolveTeam,
  fetchDynamicTeamOverview,
  fetchDynamicTeamRoster,
  fetchGenericTeamMarkets,
  fetchGenericTeamVideos,
  fetchGenericTeamPodcasts,
  fetchGenericTeamSocials,
  fetchGenericTeamNews,
  buildHubSliceForDynamicTeam,
  buildWidgetEntryForDynamicTeam
} = require('./lib/dynamicTeams');

// Top-Level All-Teams Hub, Video Quality & First-Party Analytics
const { fetchManUtdSummary, fetchIndiaCricketSummary, fetchSrhSummary, buildUnifiedHub } = require('./lib/hub');
const { curateHubVideos } = require('./lib/videoQuality');
const {
  getPublicAuthConfig,
  verifyOwnerRequest,
  recordAnalyticsEvent,
  updateVisitorMeta,
  getAnalyticsSummary
} = require('./lib/analytics');

async function withBeatWire(teamKey, fetcher) {
  const base = await fetcher();
  const beatWire = await fetchTeamBeatWire(teamKey, base?.reddit || [], base?.bluesky || []).catch(() => []);
  return { ...base, beatWire };
}

const app = express();
app.use(compression());
app.use(express.json({ limit: '32kb' }));
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '10m' }));

const cache = new Map();
const inflight = new Map();
const COLD_SNAPSHOT_MAX_AGE_MS = 6 * 60 * 60 * 1000;

// Add lightweight HTTP caching for non-forced public API GETs so repeat tab switches are 0ms
app.use('/api', (req, res, next) => {
  if (req.method === 'GET' && req.query.refresh !== '1' && !req.path.startsWith('/analytics') && req.path !== '/auth-config') {
    res.set('Cache-Control', 'public, max-age=20, stale-while-revalidate=120');
  } else {
    res.set('Cache-Control', 'no-store');
  }
  next();
});

function hasUsefulContent(key, data) {
  if (!data || typeof data !== 'object') return false;
  if (key === 'news' || key.endsWith('_news')) return Array.isArray(data.articles) && data.articles.length > 0;
  if (key === 'videos' || key.endsWith('_videos')) return Array.isArray(data.videos) && data.videos.length > 0;
  if (key === 'podcasts') return (data.pistonsEpisodes?.length || 0) + (data.nationalMentions?.length || 0) > 0;
  if (key.endsWith('_podcasts')) return (data.teamEpisodes?.length || 0) + (data.nationalMentions?.length || 0) > 0;
  if (key === 'socials' || key.endsWith('_socials')) {
    return (Array.isArray(data.reddit) && data.reddit.length > 0) || (Array.isArray(data.beatWire) && data.beatWire.length > 0);
  }
  if (key.startsWith('hub_')) return Array.isArray(data.news) && data.news.length > 0;
  if (key === 'roster' || key.endsWith('_roster')) {
    return (Array.isArray(data.players) && data.players.length > 0) || (Number(data.rosterCount) > 0);
  }
  return true;
}

function refreshInBackground(key, ttlMs, fetcher, persistToFirestore) {
  if (inflight.has(key)) return inflight.get(key);
  const run = (async () => {
    try {
      const fresh = await fetcher();
      const prev = cache.get(key)?.data;
      const useful = hasUsefulContent(key, fresh);

      if (!useful && prev && hasUsefulContent(key, prev)) {
        // Keep existing good data with a short 30s retry cooldown instead of poisoning cache with empty arrays
        cache.set(key, { data: prev, fetchedAt: Date.now() - ttlMs + 30000 });
        return prev;
      }

      if (!useful) {
        // Do not persist empty/timed-out results to Firestore; retry again after 15s
        cache.set(key, { data: fresh, fetchedAt: Date.now() - ttlMs + 15000 });
        return fresh;
      }

      cache.set(key, { data: fresh, fetchedAt: Date.now() });
      if (persistToFirestore && fresh) {
        const count = Array.isArray(fresh.articles) ? fresh.articles.length
          : Array.isArray(fresh.videos) ? fresh.videos.length
          : Array.isArray(fresh.teamEpisodes) ? fresh.teamEpisodes.length
          : Array.isArray(fresh.pistonsEpisodes) ? fresh.pistonsEpisodes.length
          : Array.isArray(fresh.reddit) ? fresh.reddit.length
          : Array.isArray(fresh.news) ? fresh.news.length
          : Array.isArray(fresh.games) ? fresh.games.length : 0;
        saveFeedSnapshot(key, fresh, count).catch(() => {});
      }
      return fresh;
    } catch (err) {
      console.error(`[API] Section "${key}" failed:`, err.message);
      throw err;
    } finally {
      inflight.delete(key);
    }
  })();
  inflight.set(key, run);
  return run;
}

async function raceWithFallback(promise, fallbackData, budgetMs = 3000) {
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve({ __fallback: true }), budgetMs);
  });
  try {
    const res = await Promise.race([promise.catch(() => ({ __fallback: true })), timeout]);
    clearTimeout(timer);
    return res && res.__fallback ? fallbackData : res;
  } catch {
    clearTimeout(timer);
    return fallbackData;
  }
}

async function getCachedSection(key, ttlMs, fetcher, persistToFirestore = true, forceRefresh = false) {
  const now = Date.now();
  const entry = cache.get(key);

  // 1. Fresh RAM hit -> 0ms
  if (!forceRefresh && entry && (now - entry.fetchedAt) < ttlMs && hasUsefulContent(key, entry.data)) {
    return entry.data;
  }

  // 2. Stale (but non-empty) RAM hit -> revalidate within active HTTP request CPU budget, else return stale RAM
  if (!forceRefresh && entry?.data && hasUsefulContent(key, entry.data)) {
    const live = refreshInBackground(key, ttlMs, fetcher, persistToFirestore);
    return raceWithFallback(live, entry.data, 2800);
  }

  // 3. Cold RAM miss -> check Firestore snapshot (~35ms); skip poisoned empty snapshots
  if (!forceRefresh && persistToFirestore && !inflight.has(key)) {
    try {
      const snap = await getFeedSnapshot(key);
      if (snap?.payload && hasUsefulContent(key, snap.payload)) {
        const snapAge = snap.updatedAt ? (now - new Date(snap.updatedAt).getTime()) : Infinity;
        if (snapAge < ttlMs) {
          cache.set(key, { data: snap.payload, fetchedAt: now - snapAge });
          return snap.payload;
        }
        if (snapAge < COLD_SNAPSHOT_MAX_AGE_MS) {
          cache.set(key, { data: snap.payload, fetchedAt: now - ttlMs - 1 });
          const live = refreshInBackground(key, ttlMs, fetcher, persistToFirestore);
          return raceWithFallback(live, snap.payload, 2800);
        }
      }
    } catch { /* fall through to live fetch */ }
  }

  // 4. Live fetch (forced refresh or empty/brand-new section)
  try {
    return await refreshInBackground(key, ttlMs, fetcher, persistToFirestore);
  } catch (err) {
    if (entry?.data) return { ...entry.data, stale: true };
    const snap = await getFeedSnapshot(key).catch(() => null);
    if (snap?.payload && hasUsefulContent(key, snap.payload)) return { ...snap.payload, stale: true, restoredFromDb: true };
    throw err;
  }
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, teams: ['pistons', 'warriors', 'lions', 'niners', 'manutd', 'india', 'srh'], timestamp: new Date().toISOString() });
});

// ================= 2x2 HOME SCREEN WIDGET LIVE FEED =================
app.get('/api/widget', async (req, res) => {
  res.set('Access-Control-Allow-Origin', '*');
  try {
    const force = req.query.refresh === '1';
    const liveOnly = req.query.liveOnly === '1' || req.query.liveOnly === 'true';
    const teamFilter = req.query.team
      ? String(req.query.team).toLowerCase().split(',').map((s) => s.trim()).filter(Boolean)
      : null;

    const [
      pTeam, pBoard, pSched,
      wTeam, wBoard, wSched,
      lTeam, lBoard, lSched,
      nTeam, nBoard, nSched,
      mTeam, mBoard, mSched,
      indSched, srhSched
    ] = await Promise.all([
      getCachedSection('team', 90000, fetchTeamInfo, true, force).catch(() => null),
      getCachedSection('scoreboard', 25000, fetchScoreboard, false, force).catch(() => null),
      getCachedSection('schedule', 120000, fetchSchedule, true, force).catch(() => null),
      getCachedSection('gsw_team', 90000, () => fetchTeamInfo(WARRIORS_CFG), true, force).catch(() => null),
      getCachedSection('gsw_scoreboard', 25000, () => fetchScoreboard(WARRIORS_CFG), false, force).catch(() => null),
      getCachedSection('gsw_schedule', 120000, () => fetchSchedule(WARRIORS_CFG), true, force).catch(() => null),
      getCachedSection('lions_team', 90000, fetchLionsTeamInfo, true, force).catch(() => null),
      getCachedSection('lions_scoreboard', 25000, fetchLionsScoreboard, false, force).catch(() => null),
      getCachedSection('lions_schedule', 120000, fetchLionsSchedule, true, force).catch(() => null),
      getCachedSection('sf_team', 90000, () => fetchLionsTeamInfo(NINERS_CFG), true, force).catch(() => null),
      getCachedSection('sf_scoreboard', 25000, () => fetchLionsScoreboard(NINERS_CFG), false, force).catch(() => null),
      getCachedSection('sf_schedule', 120000, () => fetchLionsSchedule(NINERS_CFG), true, force).catch(() => null),
      getCachedSection('mufc_team', 120000, fetchManUtdTeamInfo, true, force).catch(() => null),
      getCachedSection('mufc_board', 30000, fetchEplScoreboard, false, force).catch(() => null),
      getCachedSection('mufc_sched', 180000, fetchManUtdSchedule, true, force).catch(() => null),
      getCachedSection('ind_sched', 45000, fetchIndiaSchedule, true, force).catch(() => null),
      getCachedSection('srh_sched', 45000, fetchSrhSchedule, true, force).catch(() => null)
    ]);

    const fmtSportsTeam = ({ key, name, shortName, abbr, sport, accent, logo, record, boardGame, nextGame, lastGame }) => {
      const isLive = Boolean(boardGame && boardGame.state === 'in');
      const live = isLive ? {
        away: { abbr: boardGame.away?.abbr || '', name: boardGame.away?.shortName || boardGame.away?.name || '', score: String(boardGame.away?.score ?? '0'), logo: boardGame.away?.logo || '' },
        home: { abbr: boardGame.home?.abbr || '', name: boardGame.home?.shortName || boardGame.home?.name || '', score: String(boardGame.home?.score ?? '0'), logo: boardGame.home?.logo || '' },
        statusDetail: boardGame.statusDetail || 'LIVE',
        broadcast: (boardGame.broadcasts || [])[0] || '',
        summary: `${boardGame.away?.abbr || ''} ${boardGame.away?.score ?? 0} – ${boardGame.home?.score ?? 0} ${boardGame.home?.abbr || ''}`
      } : null;

      const next = nextGame ? {
        label: `${nextGame.isHome ? 'vs' : '@'} ${nextGame.opponent?.abbr || nextGame.opponent?.shortName || nextGame.opponent?.name || ''}`,
        opponent: nextGame.opponent?.shortName || nextGame.opponent?.name || '',
        opponentAbbr: nextGame.opponent?.abbr || '',
        opponentLogo: nextGame.opponent?.logo || '',
        isHome: Boolean(nextGame.isHome),
        date: nextGame.date || '',
        broadcast: (nextGame.broadcasts || [])[0] || ''
      } : null;

      const last = lastGame ? {
        result: lastGame.resultText || (lastGame.detScore !== undefined ? `${lastGame.won ? 'W' : 'L'} ${lastGame.detScore}-${lastGame.oppScore}` : ''),
        opponentAbbr: lastGame.opponent?.abbr || lastGame.opponent?.shortName || '',
        isHome: Boolean(lastGame.isHome)
      } : null;

      return { key, name, shortName, abbr, sport, accent, logo, record: record || sport, isLive, live, next, last, deepLink: `/?team=${key}` };
    };

    const mLive = mBoard?.utdGame?.state === 'in' ? mBoard.utdGame : (mSched?.liveGame ? {
      state: 'in',
      statusDetail: mSched.liveGame.statusDetail || 'LIVE',
      away: mSched.liveGame.isHome
        ? { abbr: mSched.liveGame.opponent?.abbr, score: mSched.liveGame.oppScore, logo: mSched.liveGame.opponent?.logo }
        : { abbr: 'MUN', score: mSched.liveGame.utdScore, logo: mTeam?.logo },
      home: mSched.liveGame.isHome
        ? { abbr: 'MUN', score: mSched.liveGame.utdScore, logo: mTeam?.logo }
        : { abbr: mSched.liveGame.opponent?.abbr, score: mSched.liveGame.oppScore, logo: mSched.liveGame.opponent?.logo },
      broadcasts: mSched.liveGame.broadcasts || []
    } : null);

    const indLive = indSched?.liveMatches?.[0] || null;
    const srhLive = srhSched?.liveMatches?.[0] || null;

    let teams = [
      fmtSportsTeam({
        key: 'pistons', name: 'Detroit Pistons', shortName: 'Pistons', abbr: 'DET', sport: 'NBA',
        accent: '#00c4d4', logo: pTeam?.logo || 'https://a.espncdn.com/i/teamlogos/nba/500/det.png',
        record: pTeam?.record || '', boardGame: pBoard?.pistonsGame, nextGame: pSched?.nextGame, lastGame: pSched?.lastGame
      }),
      fmtSportsTeam({
        key: 'warriors', name: 'Golden State Warriors', shortName: 'Warriors', abbr: 'GS', sport: 'NBA',
        accent: '#fdb927', logo: wTeam?.logo || 'https://a.espncdn.com/i/teamlogos/nba/500/gs.png',
        record: wTeam?.record || '', boardGame: wBoard?.teamGame, nextGame: wSched?.nextGame, lastGame: wSched?.lastGame
      }),
      fmtSportsTeam({
        key: 'lions', name: 'Detroit Lions', shortName: 'Lions', abbr: 'DET', sport: 'NFL',
        accent: '#1898e0', logo: lTeam?.logo || 'https://a.espncdn.com/i/teamlogos/nfl/500/det.png',
        record: lTeam?.record || '', boardGame: lBoard?.lionsGame, nextGame: lSched?.nextGame, lastGame: lSched?.lastGame
      }),
      fmtSportsTeam({
        key: 'niners', name: 'San Francisco 49ers', shortName: '49ers', abbr: 'SF', sport: 'NFL',
        accent: '#d4af37', logo: nTeam?.logo || 'https://a.espncdn.com/i/teamlogos/nfl/500/sf.png',
        record: nTeam?.record || '', boardGame: nBoard?.teamGame, nextGame: nSched?.nextGame, lastGame: nSched?.lastGame
      }),
      fmtSportsTeam({
        key: 'manutd', name: 'Manchester United', shortName: 'Man Utd', abbr: 'MUN', sport: 'EPL',
        accent: '#ef4444', logo: mTeam?.logo || 'https://a.espncdn.com/i/teamlogos/soccer/500/360.png',
        record: mTeam?.record || 'Premier League', boardGame: mLive, nextGame: mSched?.nextGame, lastGame: mSched?.lastGame
      }),
      {
        key: 'india', name: "India Men's Cricket", shortName: 'India', abbr: 'IND', sport: 'CRICKET',
        accent: '#3b82f6', logo: 'https://a.espncdn.com/i/teamlogos/cricket/500/6.png',
        record: indSched?.iccRankings ? `T20I ${indSched.iccRankings.t20i} · ODI ${indSched.iccRankings.odi}` : 'Team India',
        isLive: Boolean(indLive),
        live: indLive ? {
          summary: indLive.scoreLine || indLive.matchLabel || 'India Live',
          statusDetail: indLive.status || `${indLive.format || 'CRICKET'} · LIVE`,
          link: indLive.cricbuzzUrl || '/?team=india'
        } : null,
        next: indSched?.nextMatch ? {
          label: indSched.nextMatch.matchLabel || `vs ${indSched.nextMatch.opponent}`,
          opponent: indSched.nextMatch.opponent || '',
          opponentAbbr: indSched.nextMatch.opponentShort || (indSched.nextMatch.opponent || '').slice(0, 3).toUpperCase(),
          opponentLogo: '',
          isHome: true,
          date: indSched.nextMatch.date || '',
          broadcast: indSched.nextMatch.broadcast || ''
        } : null,
        last: indSched?.lastMatch ? {
          result: indSched.lastMatch.scoreLine || indSched.lastMatch.result || 'Final',
          opponentAbbr: indSched.lastMatch.opponentShort || (indSched.lastMatch.opponent || '').slice(0, 3).toUpperCase(),
          isHome: true
        } : null,
        deepLink: '/?team=india'
      },
      {
        key: 'srh', name: 'Sunrisers Hyderabad', shortName: 'Sunrisers', abbr: 'SRH', sport: 'IPL',
        accent: '#f97316', logo: '/srh-logo.svg',
        record: 'IPL 2026: 3rd (9-5)',
        isLive: Boolean(srhLive),
        live: srhLive ? {
          summary: srhLive.scoreLine || srhLive.matchLabel || 'SRH Live',
          statusDetail: srhLive.status || 'IPL · LIVE',
          link: srhLive.cricbuzzUrl || '/?team=srh'
        } : null,
        next: srhSched?.nextMatch ? {
          label: srhSched.nextMatch.matchLabel || 'IPL 2027 Opener',
          opponent: srhSched.nextMatch.opponent || 'IPL 2027',
          opponentAbbr: srhSched.nextMatch.opponentShort || 'IPL',
          opponentLogo: '',
          isHome: true,
          date: srhSched.nextMatch.date || '',
          broadcast: srhSched.nextMatch.broadcast || ''
        } : null,
        last: srhSched?.lastMatch ? {
          result: srhSched.lastMatch.scoreLine || srhSched.lastMatch.status || 'Final',
          opponentAbbr: srhSched.lastMatch.opponentShort || '',
          isHome: true
        } : null,
        deepLink: '/?team=srh'
      }
    ];

    const rawTeamQuery = req.query.teams || req.query.team || '';
    const requestedKeys = rawTeamQuery
      ? String(rawTeamQuery).toLowerCase().split(',').map((s) => s.trim()).filter(Boolean).slice(0, 12)
      : null;

    if (requestedKeys && requestedKeys.length) {
      const curatedSet = new Set(DEFAULT_TEAM_KEYS);
      const dynamicKeys = requestedKeys.filter((k) => !curatedSet.has(k));
      const dynEntries = (await Promise.all(dynamicKeys.map(async (k) => {
        const meta = await resolveTeam(k).catch(() => null);
        if (!meta) return null;
        const ov = await getCachedSection(`dyn_${meta.key}_overview`, 90000, () => fetchDynamicTeamOverview(meta), false, force).catch(() => null);
        return ov ? buildWidgetEntryForDynamicTeam(meta, ov) : null;
      }))).filter(Boolean);
      const byKey = new Map([...teams, ...dynEntries].map((t) => [t.key, t]));
      teams = requestedKeys.map((k) => byKey.get(k)).filter(Boolean);
    }

    // Sort: ongoing LIVE matches first, then soonest upcoming match chronologically
    teams.sort((a, b) => {
      if (a.isLive && !b.isLive) return -1;
      if (!a.isLive && b.isLive) return 1;
      const ta = a.next?.date ? new Date(a.next.date).getTime() : Infinity;
      const tb = b.next?.date ? new Date(b.next.date).getTime() : Infinity;
      return ta - tb;
    });

    const totalTeams = teams.length;
    const liveCount = teams.filter((t) => t.isLive).length;
    if (liveOnly) {
      teams = teams.filter((t) => t.isLive);
    }

    res.json({ liveCount, totalTeams, teams, updatedAt: new Date().toISOString() });
  } catch (err) {
    res.status(502).json({ error: 'Failed to load widget scores.', detail: err.message });
  }
});

// ================= MULTI-LEAGUE TEAM CATALOG =================
app.get('/api/catalog', async (req, res) => {
  try {
    const cat = await getCatalog(req.query.refresh === '1');
    res.set('Cache-Control', 'public, max-age=1800, stale-while-revalidate=3600');
    res.json({
      leagues: cat.leagues,
      teams: cat.teams,
      defaultTeams: cat.defaultTeams,
      updatedAt: cat.updatedAt
    });
  } catch (err) {
    res.status(502).json({ error: 'Failed to load team catalog.', detail: err.message });
  }
});

// ================= TOP-LEVEL ALL-TEAMS HUB (DEFAULT OR CUSTOM ?teams=) =================
app.get('/api/hub', async (req, res) => {
  try {
    const force = req.query.refresh === '1';
    const rawTeams = req.query.teams
      ? String(req.query.teams).toLowerCase().split(',').map((s) => s.trim()).filter(Boolean).slice(0, 12)
      : null;
    const isDefaultSelection = !rawTeams || rawTeams.length === 0 ||
      (rawTeams.length === DEFAULT_TEAM_KEYS.length && rawTeams.every((k, i) => k === DEFAULT_TEAM_KEYS[i]));

    if (isDefaultSelection) {
      const [
        pTeam, pBoard, pSched, pStand, pNews,
        wTeam, wBoard, wSched, wStand, wNews,
        lTeam, lBoard, lSched, lStand, lNews,
        nTeam, nBoard, nSched, nStand, nNews,
        manutd, india, srh
      ] = await Promise.all([
        getCachedSection('team', 90000, fetchTeamInfo, true, force).catch(() => null),
        getCachedSection('scoreboard', 30000, fetchScoreboard, false, force).catch(() => null),
        getCachedSection('schedule', 120000, fetchSchedule, true, force).catch(() => null),
        getCachedSection('standings', 240000, fetchStandings, true, force).catch(() => null),
        getCachedSection('news', 240000, fetchPistonsNews, true, force).catch(() => null),
        getCachedSection('gsw_team', 90000, () => fetchTeamInfo(WARRIORS_CFG), true, force).catch(() => null),
        getCachedSection('gsw_scoreboard', 30000, () => fetchScoreboard(WARRIORS_CFG), false, force).catch(() => null),
        getCachedSection('gsw_schedule', 120000, () => fetchSchedule(WARRIORS_CFG), true, force).catch(() => null),
        getCachedSection('gsw_standings', 240000, () => fetchStandings(WARRIORS_CFG), true, force).catch(() => null),
        getCachedSection('gsw_news', 240000, fetchWarriorsNews, true, force).catch(() => null),
        getCachedSection('lions_team', 90000, fetchLionsTeamInfo, true, force).catch(() => null),
        getCachedSection('lions_scoreboard', 30000, fetchLionsScoreboard, false, force).catch(() => null),
        getCachedSection('lions_schedule', 120000, fetchLionsSchedule, true, force).catch(() => null),
        getCachedSection('lions_standings', 240000, fetchNflStandings, true, force).catch(() => null),
        getCachedSection('lions_news', 240000, fetchLionsNews, true, force).catch(() => null),
        getCachedSection('sf_team', 90000, () => fetchLionsTeamInfo(NINERS_CFG), true, force).catch(() => null),
        getCachedSection('sf_scoreboard', 30000, () => fetchLionsScoreboard(NINERS_CFG), false, force).catch(() => null),
        getCachedSection('sf_schedule', 120000, () => fetchLionsSchedule(NINERS_CFG), true, force).catch(() => null),
        getCachedSection('sf_standings', 240000, () => fetchNflStandings(NINERS_CFG), true, force).catch(() => null),
        getCachedSection('sf_news', 240000, fetchNinersNews, true, force).catch(() => null),
        getCachedSection('hub_manutd', 240000, fetchManUtdSummary, true, force).catch(() => null),
        getCachedSection('hub_india', 300000, fetchIndiaCricketSummary, true, force).catch(() => null),
        getCachedSection('hub_srh', 300000, fetchSrhSummary, true, force).catch(() => null)
      ]);

      const hub = buildUnifiedHub({
        pistons: { team: pTeam, scoreboard: pBoard, schedule: pSched, standings: pStand, topNews: pNews?.articles || [] },
        warriors: { team: wTeam, scoreboard: wBoard, schedule: wSched, standings: wStand, topNews: wNews?.articles || [] },
        lions: { team: lTeam, scoreboard: lBoard, schedule: lSched, standings: lStand, topNews: lNews?.articles || [] },
        niners: { team: nTeam, scoreboard: nBoard, schedule: nSched, standings: nStand, topNews: nNews?.articles || [] },
        manutd, india, srh
      });
      Object.values(hub.teams).forEach((t) => { if (t) t.hasFullCorner = true; });
      return res.json({ teamKeys: DEFAULT_TEAM_KEYS, ...hub, serverTime: new Date().toISOString() });
    }

    // Custom multi-user team list: fetch only requested curated + dynamic teams in parallel
    const curatedSet = new Set(DEFAULT_TEAM_KEYS);
    const wantedCurated = rawTeams.filter((k) => curatedSet.has(k));
    const wantedDynamic = rawTeams.filter((k) => !curatedSet.has(k));

    const fetchCuratedPiece = async (key) => {
      if (key === 'pistons') {
        const [team, scoreboard, schedule, standings, news] = await Promise.all([
          getCachedSection('team', 90000, fetchTeamInfo, true, force).catch(() => null),
          getCachedSection('scoreboard', 30000, fetchScoreboard, false, force).catch(() => null),
          getCachedSection('schedule', 120000, fetchSchedule, true, force).catch(() => null),
          getCachedSection('standings', 240000, fetchStandings, true, force).catch(() => null),
          getCachedSection('news', 240000, fetchPistonsNews, true, force).catch(() => null)
        ]);
        return { key, data: { team, scoreboard, schedule, standings, topNews: news?.articles || [] } };
      }
      if (key === 'warriors') {
        const [team, scoreboard, schedule, standings, news] = await Promise.all([
          getCachedSection('gsw_team', 90000, () => fetchTeamInfo(WARRIORS_CFG), true, force).catch(() => null),
          getCachedSection('gsw_scoreboard', 30000, () => fetchScoreboard(WARRIORS_CFG), false, force).catch(() => null),
          getCachedSection('gsw_schedule', 120000, () => fetchSchedule(WARRIORS_CFG), true, force).catch(() => null),
          getCachedSection('gsw_standings', 240000, () => fetchStandings(WARRIORS_CFG), true, force).catch(() => null),
          getCachedSection('gsw_news', 240000, fetchWarriorsNews, true, force).catch(() => null)
        ]);
        return { key, data: { team, scoreboard, schedule, standings, topNews: news?.articles || [] } };
      }
      if (key === 'lions') {
        const [team, scoreboard, schedule, standings, news] = await Promise.all([
          getCachedSection('lions_team', 90000, fetchLionsTeamInfo, true, force).catch(() => null),
          getCachedSection('lions_scoreboard', 30000, fetchLionsScoreboard, false, force).catch(() => null),
          getCachedSection('lions_schedule', 120000, fetchLionsSchedule, true, force).catch(() => null),
          getCachedSection('lions_standings', 240000, fetchNflStandings, true, force).catch(() => null),
          getCachedSection('lions_news', 240000, fetchLionsNews, true, force).catch(() => null)
        ]);
        return { key, data: { team, scoreboard, schedule, standings, topNews: news?.articles || [] } };
      }
      if (key === 'niners') {
        const [team, scoreboard, schedule, standings, news] = await Promise.all([
          getCachedSection('sf_team', 90000, () => fetchLionsTeamInfo(NINERS_CFG), true, force).catch(() => null),
          getCachedSection('sf_scoreboard', 30000, () => fetchLionsScoreboard(NINERS_CFG), false, force).catch(() => null),
          getCachedSection('sf_schedule', 120000, () => fetchLionsSchedule(NINERS_CFG), true, force).catch(() => null),
          getCachedSection('sf_standings', 240000, () => fetchNflStandings(NINERS_CFG), true, force).catch(() => null),
          getCachedSection('sf_news', 240000, fetchNinersNews, true, force).catch(() => null)
        ]);
        return { key, data: { team, scoreboard, schedule, standings, topNews: news?.articles || [] } };
      }
      if (key === 'manutd') return { key, data: await getCachedSection('hub_manutd', 240000, fetchManUtdSummary, true, force).catch(() => null) };
      if (key === 'india') return { key, data: await getCachedSection('hub_india', 300000, fetchIndiaCricketSummary, true, force).catch(() => null) };
      if (key === 'srh') return { key, data: await getCachedSection('hub_srh', 300000, fetchSrhSummary, true, force).catch(() => null) };
      return null;
    };

    const [curatedParts, dynamicParts] = await Promise.all([
      Promise.all(wantedCurated.map(fetchCuratedPiece)),
      Promise.all(wantedDynamic.map(async (k) => {
        const meta = await resolveTeam(k).catch(() => null);
        if (!meta) return null;
        const ov = await getCachedSection(`dyn_${meta.key}_overview`, 120000, () => fetchDynamicTeamOverview(meta), false, force).catch(() => null);
        return ov ? { key: meta.key, slice: buildHubSliceForDynamicTeam(meta, ov) } : null;
      }))
    ]);

    const curatedArg = {};
    for (const p of curatedParts) if (p) curatedArg[p.key] = p.data;
    const curatedHub = wantedCurated.length ? buildUnifiedHub(curatedArg) : { teams: {}, calendar: [], recentResults: [], news: [] };

    const teamsOut = {};
    for (const k of wantedCurated) {
      if (curatedHub.teams?.[k]) teamsOut[k] = { ...curatedHub.teams[k], hasFullCorner: true };
    }
    const calendarAll = [...(curatedHub.calendar || [])];
    const recentAll = [...(curatedHub.recentResults || [])];
    const newsAll = [...(curatedHub.news || [])];

    for (const dp of dynamicParts) {
      if (!dp) continue;
      teamsOut[dp.key] = dp.slice.teamCard;
      calendarAll.push(...dp.slice.calendar);
      recentAll.push(...dp.slice.recentResults);
      newsAll.push(...dp.slice.news);
    }

    calendarAll.sort((a, b) => (a.isLive !== b.isLive ? (a.isLive ? -1 : 1) : new Date(a.date) - new Date(b.date)));
    recentAll.sort((a, b) => (a.isLive !== b.isLive ? (a.isLive ? -1 : 1) : new Date(b.date) - new Date(a.date)));
    const seenNews = new Set();
    const dedupedNews = [];
    for (const n of newsAll.sort((a, b) => new Date(b.pubDate) - new Date(a.pubDate))) {
      const nk = String(n.title || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 48);
      if (!nk || seenNews.has(nk)) continue;
      seenNews.add(nk);
      dedupedNews.push(n);
    }

    const validKeys = rawTeams.filter((k) => Boolean(teamsOut[k]));
    res.json({
      teamKeys: validKeys,
      teams: teamsOut,
      calendar: calendarAll.slice(0, 22),
      recentResults: recentAll.slice(0, 18),
      news: dedupedNews.slice(0, 50),
      updatedAt: new Date().toISOString(),
      serverTime: new Date().toISOString()
    });
  } catch (err) {
    res.status(502).json({ error: 'Failed to load Hub.', detail: err.message });
  }
});

// ================= COMBINED ALL-TEAMS VIDEOS & PODCASTS HUB =================
const CURATED_SHORT_NAMES = {
  pistons: 'Pistons',
  warriors: 'Warriors',
  lions: 'Lions',
  niners: '49ers',
  manutd: 'Man Utd',
  india: 'India',
  srh: 'SRH'
};

function isOfficialVideoChannel(ch) {
  const c = String(ch || '').toLowerCase();
  return /\b(nba|nfl|espn|nbc sports|fox sports|cbs sports|prime video|tnt|premier league|laliga|serie a|bundesliga|mls|bcci|ipl|icc|star sports|sky sports|tnt sports|house of highlights|bleacher report|detroit pistons|golden state warriors|detroit lions|san francisco 49ers|manchester united|real madrid|fc barcelona|arsenal|liverpool|chelsea|manchester city)\b/.test(c);
}

function parseRelVideoMs(v) {
  const lbl = String(v?.publishedLabel || '').toLowerCase().trim();
  if (lbl) {
    if (lbl.includes('just now') || lbl === 'live' || lbl.startsWith('live ')) return Date.now();
    const m = lbl.match(/(\d+)\s*(seconds?|secs?|s|minutes?|mins?|months?|mos?|mo|m|hours?|hrs?|h|days?|d|weeks?|wks?|w|years?|yrs?|y)\b/);
    if (m) {
      const n = Number(m[1]), u = m[2];
      let mult = 3600000;
      if (u === 's' || u.startsWith('sec')) mult = 1000;
      else if (u === 'mo' || u.startsWith('mo')) mult = 30 * 86400000;
      else if (u === 'm' || u.startsWith('min')) mult = 60000;
      else if (u === 'h' || u.startsWith('hr') || u.startsWith('hour')) mult = 3600000;
      else if (u === 'd' || u.startsWith('day')) mult = 86400000;
      else if (u === 'w' || u.startsWith('wk') || u.startsWith('week')) mult = 7 * 86400000;
      else if (u === 'y' || u.startsWith('yr') || u.startsWith('year')) mult = 365 * 86400000;
      return Date.now() - n * mult;
    }
  }
  const ts = new Date(v?.publishedAt || 0).getTime();
  return Number.isFinite(ts) ? ts : 0;
}

app.get('/api/hub/videos', async (req, res) => {
  try {
    const force = req.query.refresh === '1';
    const rawTeams = req.query.teams
      ? String(req.query.teams).toLowerCase().split(',').map((s) => s.trim()).filter(Boolean).slice(0, 12)
      : DEFAULT_TEAM_KEYS;
    const keys = rawTeams.length ? rawTeams : DEFAULT_TEAM_KEYS;

    const fetchOne = async (key) => {
      if (key === 'pistons') return { key, name: 'Pistons', data: await getCachedSection('videos', 360000, fetchPistonsVideos, true, force).catch(() => null) };
      if (key === 'warriors') return { key, name: 'Warriors', data: await getCachedSection('gsw_videos', 360000, fetchWarriorsVideos, true, force).catch(() => null) };
      if (key === 'lions') return { key, name: 'Lions', data: await getCachedSection('lions_videos', 360000, fetchLionsVideos, true, force).catch(() => null) };
      if (key === 'niners') return { key, name: '49ers', data: await getCachedSection('sf_videos', 360000, fetchNinersVideos, true, force).catch(() => null) };
      if (key === 'manutd') return { key, name: 'Man Utd', data: await getCachedSection('mufc_videos', 360000, fetchManUtdVideos, true, force).catch(() => null) };
      if (key === 'india') return { key, name: 'India', data: await getCachedSection('ind_videos', 360000, fetchIndiaVideos, true, force).catch(() => null) };
      if (key === 'srh') return { key, name: 'SRH', data: await getCachedSection('srh_videos', 360000, fetchSrhVideos, true, force).catch(() => null) };
      const meta = await resolveTeam(key).catch(() => null);
      if (!meta) return null;
      const data = await getCachedSection(`dyn_${meta.key}_videos`, 360000, () => fetchGenericTeamVideos(meta), false, force).catch(() => null);
      return { key: meta.key, name: meta.shortName || meta.name, data };
    };

    const parts = (await Promise.all(keys.map(fetchOne))).filter(Boolean);
    const seenIds = new Set();
    const merged = [];
    for (const p of parts) {
      const vids = Array.isArray(p.data?.videos) ? p.data.videos : [];
      for (const v of vids.slice(0, 14)) {
        if (!v?.videoId || seenIds.has(v.videoId)) continue;
        seenIds.add(v.videoId);
        merged.push({
          ...v,
          teamKey: p.key,
          teamLabel: CURATED_SHORT_NAMES[p.key] || p.name,
          isOfficial: typeof v.isOfficial === 'boolean' ? v.isOfficial : isOfficialVideoChannel(v.channel)
        });
      }
    }

    const out = curateHubVideos(merged, 72);
    res.json({ teamKeys: keys, videos: out, updatedAt: new Date().toISOString() });
  } catch (err) {
    res.status(502).json({ error: 'Failed to load combined videos.', detail: err.message });
  }
});

app.get('/api/hub/podcasts', async (req, res) => {
  try {
    const force = req.query.refresh === '1';
    const rawTeams = req.query.teams
      ? String(req.query.teams).toLowerCase().split(',').map((s) => s.trim()).filter(Boolean).slice(0, 12)
      : DEFAULT_TEAM_KEYS;
    const keys = rawTeams.length ? rawTeams : DEFAULT_TEAM_KEYS;

    const fetchOne = async (key) => {
      if (key === 'pistons') return { key, name: 'Pistons', data: await getCachedSection('podcasts', 600000, fetchPistonsPodcasts, true, force).catch(() => null) };
      if (key === 'warriors') return { key, name: 'Warriors', data: await getCachedSection('gsw_podcasts', 600000, fetchWarriorsPodcasts, true, force).catch(() => null) };
      if (key === 'lions') return { key, name: 'Lions', data: await getCachedSection('lions_podcasts', 600000, fetchLionsPodcasts, true, force).catch(() => null) };
      if (key === 'niners') return { key, name: '49ers', data: await getCachedSection('sf_podcasts', 600000, fetchNinersPodcasts, true, force).catch(() => null) };
      if (key === 'manutd') return { key, name: 'Man Utd', data: await getCachedSection('mufc_podcasts', 600000, fetchManUtdPodcasts, true, force).catch(() => null) };
      if (key === 'india') return { key, name: 'India', data: await getCachedSection('ind_podcasts', 600000, fetchIndiaPodcasts, true, force).catch(() => null) };
      if (key === 'srh') return { key, name: 'SRH', data: await getCachedSection('srh_podcasts', 600000, fetchSrhPodcasts, true, force).catch(() => null) };
      const meta = await resolveTeam(key).catch(() => null);
      if (!meta) return null;
      const data = await getCachedSection(`dyn_${meta.key}_podcasts`, 600000, () => fetchGenericTeamPodcasts(meta), false, force).catch(() => null);
      return { key: meta.key, name: meta.shortName || meta.name, data };
    };

    const parts = (await Promise.all(keys.map(fetchOne))).filter(Boolean);
    const seen = new Set();
    const teamEpisodes = [];
    const nationalMentions = [];

    for (const p of parts) {
      const tEps = p.data?.pistonsEpisodes || p.data?.teamEpisodes || [];
      for (const ep of tEps.slice(0, 6)) {
        const k = String(ep.audioUrl || ep.title || '').toLowerCase();
        if (!k || seen.has(k)) continue;
        seen.add(k);
        teamEpisodes.push({ ...ep, teamKey: p.key, teamLabel: CURATED_SHORT_NAMES[p.key] || p.name });
      }
      for (const ep of (p.data?.nationalMentions || []).slice(0, 4)) {
        const k = `nat_${String(ep.audioUrl || ep.title || '').toLowerCase()}`;
        if (!k || seen.has(k)) continue;
        seen.add(k);
        nationalMentions.push({ ...ep, teamKey: p.key, teamLabel: CURATED_SHORT_NAMES[p.key] || p.name });
      }
    }

    teamEpisodes.sort((a, b) => new Date(b.pubDate || 0) - new Date(a.pubDate || 0));
    nationalMentions.sort((a, b) => new Date(b.pubDate || 0) - new Date(a.pubDate || 0));
    res.json({
      teamKeys: keys,
      teamEpisodes: teamEpisodes.slice(0, 32),
      nationalMentions: nationalMentions.slice(0, 18),
      updatedAt: new Date().toISOString()
    });
  } catch (err) {
    res.status(502).json({ error: 'Failed to load combined podcasts.', detail: err.message });
  }
});

// ================= DETROIT PISTONS =================
app.get('/api/overview', async (req, res) => {
  try {
    const force = req.query.refresh === '1';
    const [team, scoreboard, schedule, standings, news] = await Promise.all([
      getCachedSection('team', 90000, fetchTeamInfo, true, force).catch(() => null),
      getCachedSection('scoreboard', 30000, fetchScoreboard, false, force).catch(() => null),
      getCachedSection('schedule', 120000, fetchSchedule, true, force).catch(() => null),
      getCachedSection('standings', 240000, fetchStandings, true, force).catch(() => null),
      getCachedSection('news', 240000, fetchPistonsNews, true, force).catch(() => null)
    ]);
    res.json({ team, scoreboard, schedule, standings, topNews: (news?.articles || []).slice(0, 8), serverTime: new Date().toISOString() });
  } catch (err) { res.status(502).json({ error: err.message }); }
});

app.get('/api/schedule', async (req, res) => {
  try {
    const f = req.query.refresh === '1';
    const [team, scoreboard, schedule] = await Promise.all([
      getCachedSection('team', 90000, fetchTeamInfo, true, f),
      getCachedSection('scoreboard', 30000, fetchScoreboard, false, f),
      getCachedSection('schedule', 120000, fetchSchedule, true, f)
    ]);
    res.json({ team, scoreboard, schedule });
  } catch (err) { res.status(502).json({ error: err.message }); }
});

app.get('/api/game/:eventId', async (req, res) => {
  const id = String(req.params.eventId || '').replace(/[^0-9]/g, '');
  if (!id) return res.status(400).json({ error: 'Invalid ID' });
  try { res.json(await getCachedSection(`game_${id}`, 30000, () => fetchGameSummary(id), false, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});

app.get('/api/standings', async (req, res) => {
  try { res.json(await getCachedSection('standings', 240000, fetchStandings, true, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});

app.get('/api/roster', async (req, res) => {
  try {
    const f = req.query.refresh === '1';
    const sched = await getCachedSection('schedule', 120000, fetchSchedule, true, false).catch(() => null);
    const data = await getCachedSection('roster', 300000, () => fetchRosterAndStats(sched?.lastGame?.id || null), true, f);
    const oppId = sched?.nextGame?.opponent?.id || null;
    res.json({
      players: data.players, projectedStarters: data.projectedStarters, pistonsInjuries: data.pistonsInjuries,
      nextOpponentInjuries: oppId && data.allTeamInjuries?.[String(oppId)] ? data.allTeamInjuries[String(oppId)] : null,
      nextOpponent: sched?.nextGame?.opponent || null, teamFourFactors: data.teamFourFactors, updatedAt: data.updatedAt
    });
  } catch (err) { res.status(502).json({ error: err.message }); }
});

app.get('/api/markets', async (req, res) => {
  try {
    const f = req.query.refresh === '1';
    const [sched, board] = await Promise.all([
      getCachedSection('schedule', 120000, fetchSchedule, true, false).catch(() => null),
      getCachedSection('scoreboard', 30000, fetchScoreboard, false, false).catch(() => null)
    ]);
    res.json(await getCachedSection('markets', 240000, () => collectAndGetMarkets(sched, board), true, f));
  } catch (err) { res.status(502).json({ error: err.message }); }
});

app.get('/api/videos', async (req, res) => {
  try { res.json(await getCachedSection('videos', 360000, fetchPistonsVideos, true, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});
app.get('/api/podcasts', async (req, res) => {
  try { res.json(await getCachedSection('podcasts', 600000, fetchPistonsPodcasts, true, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});
app.get('/api/socials', async (req, res) => {
  try { res.json(await getCachedSection('socials', 240000, () => withBeatWire('pistons', fetchPistonsSocials), true, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});
app.get('/api/news', async (req, res) => {
  try { res.json(await getCachedSection('news', 240000, fetchPistonsNews, true, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});
app.get('/api/cap', async (req, res) => {
  try { res.json(await getCachedSection('cap_pistons', 1800000, getOrSeedCapAssets, false, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});

// ================= DETROIT LIONS =================
app.get('/api/lions/overview', async (req, res) => {
  try {
    const f = req.query.refresh === '1';
    const [team, scoreboard, schedule, standings, news] = await Promise.all([
      getCachedSection('lions_team', 90000, fetchLionsTeamInfo, true, f).catch(() => null),
      getCachedSection('lions_scoreboard', 30000, fetchLionsScoreboard, false, f).catch(() => null),
      getCachedSection('lions_schedule', 120000, fetchLionsSchedule, true, f).catch(() => null),
      getCachedSection('lions_standings', 240000, fetchNflStandings, true, f).catch(() => null),
      getCachedSection('lions_news', 240000, fetchLionsNews, true, f).catch(() => null)
    ]);
    res.json({ team, scoreboard, schedule, standings, topNews: (news?.articles || []).slice(0, 8), serverTime: new Date().toISOString() });
  } catch (err) { res.status(502).json({ error: err.message }); }
});

app.get('/api/lions/schedule', async (req, res) => {
  try {
    const f = req.query.refresh === '1';
    const [team, scoreboard, schedule] = await Promise.all([
      getCachedSection('lions_team', 90000, fetchLionsTeamInfo, true, f),
      getCachedSection('lions_scoreboard', 30000, fetchLionsScoreboard, false, f),
      getCachedSection('lions_schedule', 120000, fetchLionsSchedule, true, f)
    ]);
    res.json({ team, scoreboard, schedule });
  } catch (err) { res.status(502).json({ error: err.message }); }
});

app.get('/api/lions/game/:eventId', async (req, res) => {
  const id = String(req.params.eventId || '').replace(/[^0-9]/g, '');
  if (!id) return res.status(400).json({ error: 'Invalid ID' });
  try { res.json(await getCachedSection(`lions_game_${id}`, 30000, () => fetchLionsGameSummary(id), false, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});

app.get('/api/lions/standings', async (req, res) => {
  try { res.json(await getCachedSection('lions_standings', 240000, fetchNflStandings, true, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});

app.get('/api/lions/roster', async (req, res) => {
  try {
    const f = req.query.refresh === '1';
    const sched = await getCachedSection('lions_schedule', 120000, fetchLionsSchedule, true, false).catch(() => null);
    const data = await getCachedSection('lions_roster', 300000, fetchLionsRosterAndStats, true, f);
    const oppId = sched?.nextGame?.opponent?.id || null;
    res.json({
      rosterCount: data.rosterCount, featuredStars: data.featuredStars, stats: data.stats, lionsInjuries: data.lionsInjuries,
      nextOpponentInjuries: oppId && data.allTeamInjuries?.[String(oppId)] ? data.allTeamInjuries[String(oppId)] : null,
      nextOpponent: sched?.nextGame?.opponent || null, teamProfile: data.teamProfile, updatedAt: data.updatedAt
    });
  } catch (err) { res.status(502).json({ error: err.message }); }
});

app.get('/api/lions/markets', async (req, res) => {
  try {
    const f = req.query.refresh === '1';
    const [sched, board] = await Promise.all([
      getCachedSection('lions_schedule', 120000, fetchLionsSchedule, true, false).catch(() => null),
      getCachedSection('lions_scoreboard', 30000, fetchLionsScoreboard, false, false).catch(() => null)
    ]);
    res.json(await getCachedSection('lions_markets', 240000, () => collectAndGetLionsMarkets(sched, board), true, f));
  } catch (err) { res.status(502).json({ error: err.message }); }
});

app.get('/api/lions/videos', async (req, res) => {
  try { res.json(await getCachedSection('lions_videos', 360000, fetchLionsVideos, true, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});
app.get('/api/lions/podcasts', async (req, res) => {
  try { res.json(await getCachedSection('lions_podcasts', 600000, fetchLionsPodcasts, true, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});
app.get('/api/lions/socials', async (req, res) => {
  try { res.json(await getCachedSection('lions_socials', 240000, () => withBeatWire('lions', fetchLionsSocials), true, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});
app.get('/api/lions/news', async (req, res) => {
  try { res.json(await getCachedSection('lions_news', 240000, fetchLionsNews, true, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});
app.get('/api/lions/cap', async (req, res) => {
  try { res.json(await getCachedSection('cap_lions', 1800000, getOrSeedLionsCapAssets, false, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});

// ================= GOLDEN STATE WARRIORS (NBA) =================
app.get('/api/warriors/overview', async (req, res) => {
  try {
    const f = req.query.refresh === '1';
    const [team, scoreboard, schedule, standings, news] = await Promise.all([
      getCachedSection('gsw_team', 90000, () => fetchTeamInfo(WARRIORS_CFG), true, f).catch(() => null),
      getCachedSection('gsw_scoreboard', 30000, () => fetchScoreboard(WARRIORS_CFG), false, f).catch(() => null),
      getCachedSection('gsw_schedule', 120000, () => fetchSchedule(WARRIORS_CFG), true, f).catch(() => null),
      getCachedSection('gsw_standings', 240000, () => fetchStandings(WARRIORS_CFG), true, f).catch(() => null),
      getCachedSection('gsw_news', 240000, fetchWarriorsNews, true, f).catch(() => null)
    ]);
    res.json({ team, scoreboard, schedule, standings, topNews: (news?.articles || []).slice(0, 8), serverTime: new Date().toISOString() });
  } catch (err) { res.status(502).json({ error: err.message }); }
});

app.get('/api/warriors/schedule', async (req, res) => {
  try {
    const f = req.query.refresh === '1';
    const [team, scoreboard, schedule] = await Promise.all([
      getCachedSection('gsw_team', 90000, () => fetchTeamInfo(WARRIORS_CFG), true, f),
      getCachedSection('gsw_scoreboard', 30000, () => fetchScoreboard(WARRIORS_CFG), false, f),
      getCachedSection('gsw_schedule', 120000, () => fetchSchedule(WARRIORS_CFG), true, f)
    ]);
    res.json({ team, scoreboard, schedule });
  } catch (err) { res.status(502).json({ error: err.message }); }
});

app.get('/api/warriors/standings', async (req, res) => {
  try { res.json(await getCachedSection('gsw_standings', 240000, () => fetchStandings(WARRIORS_CFG), true, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});

app.get('/api/warriors/roster', async (req, res) => {
  try {
    const f = req.query.refresh === '1';
    const sched = await getCachedSection('gsw_schedule', 120000, () => fetchSchedule(WARRIORS_CFG), true, false).catch(() => null);
    const data = await getCachedSection('gsw_roster', 300000, () => fetchRosterAndStats(sched?.lastGame?.id || null, WARRIORS_CFG), true, f);
    const oppId = sched?.nextGame?.opponent?.id || null;
    res.json({
      players: data.players, projectedStarters: data.projectedStarters, pistonsInjuries: data.pistonsInjuries,
      nextOpponentInjuries: oppId && data.allTeamInjuries?.[String(oppId)] ? data.allTeamInjuries[String(oppId)] : null,
      nextOpponent: sched?.nextGame?.opponent || null, teamFourFactors: data.teamFourFactors, updatedAt: data.updatedAt
    });
  } catch (err) { res.status(502).json({ error: err.message }); }
});

app.get('/api/warriors/markets', async (req, res) => {
  try {
    const f = req.query.refresh === '1';
    const [sched, board] = await Promise.all([
      getCachedSection('gsw_schedule', 120000, () => fetchSchedule(WARRIORS_CFG), true, false).catch(() => null),
      getCachedSection('gsw_scoreboard', 30000, () => fetchScoreboard(WARRIORS_CFG), false, false).catch(() => null)
    ]);
    res.json(await getCachedSection('gsw_markets', 240000, () => collectAndGetWarriorsMarkets(sched, board), true, f));
  } catch (err) { res.status(502).json({ error: err.message }); }
});

app.get('/api/warriors/videos', async (req, res) => {
  try { res.json(await getCachedSection('gsw_videos', 360000, fetchWarriorsVideos, true, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});
app.get('/api/warriors/podcasts', async (req, res) => {
  try { res.json(await getCachedSection('gsw_podcasts', 600000, fetchWarriorsPodcasts, true, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});
app.get('/api/warriors/socials', async (req, res) => {
  try { res.json(await getCachedSection('gsw_socials', 240000, () => withBeatWire('warriors', fetchWarriorsSocials), true, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});
app.get('/api/warriors/news', async (req, res) => {
  try { res.json(await getCachedSection('gsw_news', 240000, fetchWarriorsNews, true, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});
app.get('/api/warriors/cap', async (req, res) => {
  try { res.json(await getCachedSection('cap_warriors', 1800000, getOrSeedWarriorsCap, false, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});

// ================= SAN FRANCISCO 49ERS (NFL) =================
app.get('/api/niners/overview', async (req, res) => {
  try {
    const f = req.query.refresh === '1';
    const [team, scoreboard, schedule, standings, news] = await Promise.all([
      getCachedSection('sf_team', 90000, () => fetchLionsTeamInfo(NINERS_CFG), true, f).catch(() => null),
      getCachedSection('sf_scoreboard', 30000, () => fetchLionsScoreboard(NINERS_CFG), false, f).catch(() => null),
      getCachedSection('sf_schedule', 120000, () => fetchLionsSchedule(NINERS_CFG), true, f).catch(() => null),
      getCachedSection('sf_standings', 240000, () => fetchNflStandings(NINERS_CFG), true, f).catch(() => null),
      getCachedSection('sf_news', 240000, fetchNinersNews, true, f).catch(() => null)
    ]);
    res.json({ team, scoreboard, schedule, standings, topNews: (news?.articles || []).slice(0, 8), serverTime: new Date().toISOString() });
  } catch (err) { res.status(502).json({ error: err.message }); }
});

app.get('/api/niners/schedule', async (req, res) => {
  try {
    const f = req.query.refresh === '1';
    const [team, scoreboard, schedule] = await Promise.all([
      getCachedSection('sf_team', 90000, () => fetchLionsTeamInfo(NINERS_CFG), true, f),
      getCachedSection('sf_scoreboard', 30000, () => fetchLionsScoreboard(NINERS_CFG), false, f),
      getCachedSection('sf_schedule', 120000, () => fetchLionsSchedule(NINERS_CFG), true, f)
    ]);
    res.json({ team, scoreboard, schedule });
  } catch (err) { res.status(502).json({ error: err.message }); }
});

app.get('/api/niners/standings', async (req, res) => {
  try { res.json(await getCachedSection('sf_standings', 240000, () => fetchNflStandings(NINERS_CFG), true, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});

app.get('/api/niners/roster', async (req, res) => {
  try {
    const f = req.query.refresh === '1';
    const sched = await getCachedSection('sf_schedule', 120000, () => fetchLionsSchedule(NINERS_CFG), true, false).catch(() => null);
    const data = await getCachedSection('sf_roster', 300000, () => fetchLionsRosterAndStats(NINERS_CFG), true, f);
    const oppId = sched?.nextGame?.opponent?.id || null;
    res.json({
      rosterCount: data.rosterCount, featuredStars: data.featuredStars, stats: data.stats, lionsInjuries: data.lionsInjuries,
      nextOpponentInjuries: oppId && data.allTeamInjuries?.[String(oppId)] ? data.allTeamInjuries[String(oppId)] : null,
      nextOpponent: sched?.nextGame?.opponent || null, teamProfile: data.teamProfile, updatedAt: data.updatedAt
    });
  } catch (err) { res.status(502).json({ error: err.message }); }
});

app.get('/api/niners/markets', async (req, res) => {
  try {
    const f = req.query.refresh === '1';
    const [sched, board] = await Promise.all([
      getCachedSection('sf_schedule', 120000, () => fetchLionsSchedule(NINERS_CFG), true, false).catch(() => null),
      getCachedSection('sf_scoreboard', 30000, () => fetchLionsScoreboard(NINERS_CFG), false, false).catch(() => null)
    ]);
    res.json(await getCachedSection('sf_markets', 240000, () => collectAndGetNinersMarkets(sched, board), true, f));
  } catch (err) { res.status(502).json({ error: err.message }); }
});

app.get('/api/niners/videos', async (req, res) => {
  try { res.json(await getCachedSection('sf_videos', 360000, fetchNinersVideos, true, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});
app.get('/api/niners/podcasts', async (req, res) => {
  try { res.json(await getCachedSection('sf_podcasts', 600000, fetchNinersPodcasts, true, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});
app.get('/api/niners/socials', async (req, res) => {
  try { res.json(await getCachedSection('sf_socials', 240000, () => withBeatWire('niners', fetchNinersSocials), true, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});
app.get('/api/niners/news', async (req, res) => {
  try { res.json(await getCachedSection('sf_news', 240000, fetchNinersNews, true, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});
app.get('/api/niners/cap', async (req, res) => {
  try { res.json(await getCachedSection('cap_niners', 1800000, getOrSeedNinersCap, false, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});

// ================= MANCHESTER UNITED =================
app.get('/api/manutd/overview', async (req, res) => {
  try {
    const f = req.query.refresh === '1';
    const [team, scoreboard, schedule, standings, news] = await Promise.all([
      getCachedSection('mufc_team', 120000, fetchManUtdTeamInfo, true, f).catch(() => null),
      getCachedSection('mufc_board', 45000, fetchEplScoreboard, false, f).catch(() => null),
      getCachedSection('mufc_sched', 180000, fetchManUtdSchedule, true, f).catch(() => null),
      getCachedSection('mufc_stand', 240000, fetchEplStandings, true, f).catch(() => null),
      getCachedSection('mufc_news', 240000, fetchManUtdNews, true, f).catch(() => null)
    ]);
    res.json({ team, scoreboard, schedule, standings, topNews: (news?.articles || []).slice(0, 8), serverTime: new Date().toISOString() });
  } catch (err) { res.status(502).json({ error: err.message }); }
});

app.get('/api/manutd/match/:eventId', async (req, res) => {
  const id = String(req.params.eventId || '').replace(/[^0-9]/g, '');
  const league = String(req.query.league || 'eng.1').replace(/[^a-zA-Z0-9._-]/g, '');
  if (!id) return res.status(400).json({ error: 'Invalid match ID' });
  try { res.json(await getCachedSection(`mufc_match_${id}`, 45000, () => fetchManUtdMatchSummary(id, league), false, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});

app.get('/api/manutd/roster', async (req, res) => {
  try { res.json(await getCachedSection('mufc_roster', 300000, fetchManUtdRosterAndStats, true, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});
app.get('/api/manutd/markets', async (req, res) => {
  try {
    const f = req.query.refresh === '1';
    const sched = await getCachedSection('mufc_sched', 180000, fetchManUtdSchedule, true, false).catch(() => null);
    res.json(await getCachedSection('mufc_markets', 240000, () => collectAndGetManUtdMarkets(sched), true, f));
  } catch (err) { res.status(502).json({ error: err.message }); }
});
app.get('/api/manutd/videos', async (req, res) => {
  try { res.json(await getCachedSection('mufc_videos', 360000, fetchManUtdVideos, true, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});
app.get('/api/manutd/podcasts', async (req, res) => {
  try { res.json(await getCachedSection('mufc_podcasts', 600000, fetchManUtdPodcasts, true, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});
app.get('/api/manutd/socials', async (req, res) => {
  try { res.json(await getCachedSection('mufc_socials', 240000, () => withBeatWire('manutd', fetchManUtdSocials), true, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});
app.get('/api/manutd/news', async (req, res) => {
  try { res.json(await getCachedSection('mufc_news', 240000, fetchManUtdNews, true, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});
app.get('/api/manutd/cap', async (req, res) => {
  try { res.json(await getCachedSection('cap_manutd', 1800000, getOrSeedManUtdCap, false, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});

// ================= INDIA MEN'S CRICKET =================
app.get('/api/india/overview', async (req, res) => {
  try {
    const f = req.query.refresh === '1';
    const [schedule, news, contracts] = await Promise.all([
      getCachedSection('ind_sched', 90000, fetchIndiaSchedule, true, f).catch(() => null),
      getCachedSection('ind_news', 240000, fetchIndiaNews, true, f).catch(() => null),
      getCachedSection('cap_india', 1800000, getOrSeedIndiaContracts, false, f).catch(() => null)
    ]);
    res.json({ schedule, contracts, topNews: (news?.articles || []).slice(0, 8), serverTime: new Date().toISOString() });
  } catch (err) { res.status(502).json({ error: err.message }); }
});
app.get('/api/india/markets', async (req, res) => {
  try { res.json(await getCachedSection('ind_markets', 240000, fetchIndiaMarkets, true, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});
app.get('/api/india/videos', async (req, res) => {
  try { res.json(await getCachedSection('ind_videos', 360000, fetchIndiaVideos, true, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});
app.get('/api/india/podcasts', async (req, res) => {
  try { res.json(await getCachedSection('ind_podcasts', 600000, fetchIndiaPodcasts, true, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});
app.get('/api/india/socials', async (req, res) => {
  try { res.json(await getCachedSection('ind_socials', 240000, () => withBeatWire('india', fetchIndiaSocials), true, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});
app.get('/api/india/news', async (req, res) => {
  try { res.json(await getCachedSection('ind_news', 240000, fetchIndiaNews, true, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});
app.get('/api/india/cap', async (req, res) => {
  try { res.json(await getCachedSection('cap_india', 1800000, getOrSeedIndiaContracts, false, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});

// ================= SUNRISERS HYDERABAD (IPL) =================
app.get('/api/srh/overview', async (req, res) => {
  try {
    const f = req.query.refresh === '1';
    const [schedule, news, assets] = await Promise.all([
      getCachedSection('srh_sched', 90000, fetchSrhSchedule, true, f).catch(() => null),
      getCachedSection('srh_news', 240000, fetchSrhNews, true, f).catch(() => null),
      getCachedSection('cap_srh', 1800000, getOrSeedSrhAssets, false, f).catch(() => null)
    ]);
    res.json({ schedule, assets, topNews: (news?.articles || []).slice(0, 8), serverTime: new Date().toISOString() });
  } catch (err) { res.status(502).json({ error: err.message }); }
});
app.get('/api/srh/markets', async (req, res) => {
  try { res.json(await getCachedSection('srh_markets', 240000, fetchSrhMarkets, true, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});
app.get('/api/srh/videos', async (req, res) => {
  try { res.json(await getCachedSection('srh_videos', 360000, fetchSrhVideos, true, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});
app.get('/api/srh/podcasts', async (req, res) => {
  try { res.json(await getCachedSection('srh_podcasts', 600000, fetchSrhPodcasts, true, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});
app.get('/api/srh/socials', async (req, res) => {
  try { res.json(await getCachedSection('srh_socials', 240000, () => withBeatWire('srh', fetchSrhSocials), true, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});
app.get('/api/srh/news', async (req, res) => {
  try { res.json(await getCachedSection('srh_news', 240000, fetchSrhNews, true, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});
app.get('/api/srh/cap', async (req, res) => {
  try { res.json(await getCachedSection('cap_srh', 1800000, getOrSeedSrhAssets, false, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});

// ================= DYNAMIC TEAM ENDPOINTS (ANY CATALOG TEAM) =================
app.get('/api/team/:key/overview', async (req, res) => {
  try {
    const team = await resolveTeam(req.params.key);
    if (!team) return res.status(404).json({ error: 'Unknown team' });
    const f = req.query.refresh === '1';
    res.json(await getCachedSection(`dyn_${team.key}_overview`, 120000, () => fetchDynamicTeamOverview(team), false, f));
  } catch (err) { res.status(502).json({ error: err.message }); }
});

app.get('/api/team/:key/roster', async (req, res) => {
  try {
    const team = await resolveTeam(req.params.key);
    if (!team) return res.status(404).json({ error: 'Unknown team' });
    const f = req.query.refresh === '1';
    const ov = await getCachedSection(`dyn_${team.key}_overview`, 120000, () => fetchDynamicTeamOverview(team), false, false).catch(() => null);
    const lastId = ov?.schedule?.lastGame?.id || null;
    res.json(await getCachedSection(`dyn_${team.key}_roster`, 300000, () => fetchDynamicTeamRoster(team, lastId), false, f));
  } catch (err) { res.status(502).json({ error: err.message }); }
});

app.get('/api/team/:key/markets', async (req, res) => {
  try {
    const team = await resolveTeam(req.params.key);
    if (!team) return res.status(404).json({ error: 'Unknown team' });
    const f = req.query.refresh === '1';
    const ov = await getCachedSection(`dyn_${team.key}_overview`, 120000, () => fetchDynamicTeamOverview(team), false, false).catch(() => null);
    res.json(await getCachedSection(`dyn_${team.key}_markets`, 240000, () => fetchGenericTeamMarkets(team, ov?.schedule || null), false, f));
  } catch (err) { res.status(502).json({ error: err.message }); }
});

app.get('/api/team/:key/videos', async (req, res) => {
  try {
    const team = await resolveTeam(req.params.key);
    if (!team) return res.status(404).json({ error: 'Unknown team' });
    res.json(await getCachedSection(`dyn_${team.key}_videos`, 360000, () => fetchGenericTeamVideos(team), false, req.query.refresh === '1'));
  } catch (err) { res.status(502).json({ error: err.message }); }
});

app.get('/api/team/:key/podcasts', async (req, res) => {
  try {
    const team = await resolveTeam(req.params.key);
    if (!team) return res.status(404).json({ error: 'Unknown team' });
    res.json(await getCachedSection(`dyn_${team.key}_podcasts`, 600000, () => fetchGenericTeamPodcasts(team), false, req.query.refresh === '1'));
  } catch (err) { res.status(502).json({ error: err.message }); }
});

app.get('/api/team/:key/socials', async (req, res) => {
  try {
    const team = await resolveTeam(req.params.key);
    if (!team) return res.status(404).json({ error: 'Unknown team' });
    res.json(await getCachedSection(`dyn_${team.key}_socials`, 240000, () => fetchGenericTeamSocials(team), false, req.query.refresh === '1'));
  } catch (err) { res.status(502).json({ error: err.message }); }
});

app.get('/api/team/:key/news', async (req, res) => {
  try {
    const team = await resolveTeam(req.params.key);
    if (!team) return res.status(404).json({ error: 'Unknown team' });
    res.json(await getCachedSection(`dyn_${team.key}_news`, 240000, () => fetchGenericTeamNews(team), false, req.query.refresh === '1'));
  } catch (err) { res.status(502).json({ error: err.message }); }
});

// ================= CRICKET FULL SCORECARD (INDIA & SRH) =================
app.get('/api/cricket/scorecard/:matchId', async (req, res) => {
  const id = String(req.params.matchId || '').replace(/[^0-9]/g, '');
  if (!id) return res.status(400).json({ error: 'Invalid cricket match ID' });
  try {
    const force = req.query.refresh === '1';
    const data = await getCachedSection(`cricket_sc_${id}`, 30000, () => fetchCricketScorecard(id), false, force);
    res.json(data);
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

// ================= FIRST-PARTY ANALYTICS & OWNER DASHBOARD =================
app.get('/api/auth-config', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    res.json(getPublicAuthConfig());
  } catch (err) {
    res.status(500).json({ error: 'Firebase Web config unavailable.' });
  }
});

app.post('/api/analytics/event', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const out = await recordAnalyticsEvent(req.body || {});
    res.status(out.accepted ? 202 : 400).json(out);
  } catch (err) {
    res.status(500).json({ accepted: false });
  }
});

app.get('/api/analytics/summary', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    await verifyOwnerRequest(req);
    const days = Number(req.query.days) || 14;
    const excludeIgnored = req.query.excludeIgnored === '1';
    const summary = await getAnalyticsSummary(days, excludeIgnored);
    res.json(summary);
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message || 'Analytics unavailable.' });
  }
});

app.post('/api/analytics/visitor/:visitorId', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    await verifyOwnerRequest(req);
    const out = await updateVisitorMeta(req.params.visitorId, req.body || {});
    res.json(out);
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message || 'Update failed.' });
  }
});

app.get('/analytics', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.sendFile(path.join(__dirname, 'public', 'analytics.html'));
});

app.get('/widget', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'widget.html'));
});

app.get('/guide', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'guide.html'));
});

app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// On Cloud Run (request-based CPU), background timers between HTTP requests run with throttled CPU
// and cause upstream fetches to time out. Keep all data fresh on-demand during active HTTP requests.
initFirestore();

const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';
app.listen(PORT, HOST, () => {
  console.log(`SportsHub listening at http://localhost:${PORT}`);
});
