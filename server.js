const express = require('express');
const compression = require('compression');
const path = require('path');

const {
  initFirestore,
  saveFeedSnapshot,
  getFeedSnapshot,
  getFeedSnapshotsBatch,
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

// Smart static caching: no-cache for HTML/SW/manifest so updates land instantly; 7d for icons & versioned assets
app.use(express.static(path.join(__dirname, 'public'), {
  setHeaders(res, filePath) {
    const base = path.basename(filePath);
    if (base.endsWith('.html') || base === 'sw.js' || base === 'manifest.json') {
      res.setHeader('Cache-Control', 'public, no-cache');
    } else if (/\.(png|jpe?g|svg|ico|webp|woff2?)$/i.test(base)) {
      res.setHeader('Cache-Control', 'public, max-age=604800');
    } else {
      // JS & CSS are cache-busted with ?v=NN in index.html
      res.setHeader('Cache-Control', 'public, max-age=86400');
    }
  }
}));

const cache = new Map();
const inflight = new Map();
const COLD_SNAPSHOT_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const STALE_RAM_RACE_MS = 180;
const COLD_DB_RACE_MS = 200;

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
        cache.set(key, { data: prev, fetchedAt: Date.now() - ttlMs + 30000 });
        return prev;
      }

      if (!useful) {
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

async function raceWithFallback(promise, fallbackData, budgetMs = STALE_RAM_RACE_MS) {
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

  // 2. Stale (but non-empty) RAM hit -> if already refreshing, return 0ms; else brief race (180ms) & background SWR
  if (!forceRefresh && entry?.data && hasUsefulContent(key, entry.data)) {
    if (inflight.has(key)) return entry.data;
    const live = refreshInBackground(key, ttlMs, fetcher, persistToFirestore);
    return raceWithFallback(live, entry.data, STALE_RAM_RACE_MS);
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
          return raceWithFallback(live, snap.payload, COLD_DB_RACE_MS);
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

// Helper for concise single-section cached GET routes
function cachedGet(route, key, ttlMs, fetcher, persist = true) {
  app.get(route, async (req, res) => {
    try {
      res.json(await getCachedSection(key, ttlMs, fetcher, persist, req.query.refresh === '1'));
    } catch (err) {
      res.status(502).json({ error: err.message });
    }
  });
}

function parseTeamQuery(raw, fallback = null) {
  if (!raw) return fallback;
  const list = String(raw).toLowerCase().split(',').map((s) => s.trim()).filter(Boolean).slice(0, 12);
  return list.length ? list : fallback;
}

// ================= CURATED TEAM DEFINITIONS =================
const CURATED_SHORT_NAMES = {
  pistons: 'Pistons',
  warriors: 'Warriors',
  lions: 'Lions',
  niners: '49ers',
  manutd: 'Man Utd',
  india: 'India',
  srh: 'SRH'
};

const CURATED_VIDEO_FEEDS = {
  pistons: { key: 'videos', fn: fetchPistonsVideos },
  warriors: { key: 'gsw_videos', fn: fetchWarriorsVideos },
  lions: { key: 'lions_videos', fn: fetchLionsVideos },
  niners: { key: 'sf_videos', fn: fetchNinersVideos },
  manutd: { key: 'mufc_videos', fn: fetchManUtdVideos },
  india: { key: 'ind_videos', fn: fetchIndiaVideos },
  srh: { key: 'srh_videos', fn: fetchSrhVideos }
};

const CURATED_PODCAST_FEEDS = {
  pistons: { key: 'podcasts', fn: fetchPistonsPodcasts },
  warriors: { key: 'gsw_podcasts', fn: fetchWarriorsPodcasts },
  lions: { key: 'lions_podcasts', fn: fetchLionsPodcasts },
  niners: { key: 'sf_podcasts', fn: fetchNinersPodcasts },
  manutd: { key: 'mufc_podcasts', fn: fetchManUtdPodcasts },
  india: { key: 'ind_podcasts', fn: fetchIndiaPodcasts },
  srh: { key: 'srh_podcasts', fn: fetchSrhPodcasts }
};

const ESPN_CURATED_TEAMS = [
  {
    key: 'pistons', prefix: '/api', sport: 'nba',
    cacheKeys: { team: 'team', board: 'scoreboard', sched: 'schedule', stand: 'standings', roster: 'roster', markets: 'markets', videos: 'videos', podcasts: 'podcasts', socials: 'socials', news: 'news', cap: 'cap_pistons' },
    fetchTeam: fetchTeamInfo, fetchBoard: fetchScoreboard, fetchSched: fetchSchedule, fetchStand: fetchStandings,
    fetchRoster: (lastId) => fetchRosterAndStats(lastId),
    fetchMarkets: collectAndGetMarkets, fetchVideos: fetchPistonsVideos, fetchPodcasts: fetchPistonsPodcasts,
    fetchSocials: fetchPistonsSocials, fetchNews: fetchPistonsNews, fetchCap: getOrSeedCapAssets,
    widget: { name: 'Detroit Pistons', shortName: 'Pistons', abbr: 'DET', sport: 'NBA', accent: '#00c4d4', logo: 'https://a.espncdn.com/i/teamlogos/nba/500/det.png', boardField: 'pistonsGame' }
  },
  {
    key: 'warriors', prefix: '/api/warriors', sport: 'nba',
    cacheKeys: { team: 'gsw_team', board: 'gsw_scoreboard', sched: 'gsw_schedule', stand: 'gsw_standings', roster: 'gsw_roster', markets: 'gsw_markets', videos: 'gsw_videos', podcasts: 'gsw_podcasts', socials: 'gsw_socials', news: 'gsw_news', cap: 'cap_warriors' },
    fetchTeam: () => fetchTeamInfo(WARRIORS_CFG), fetchBoard: () => fetchScoreboard(WARRIORS_CFG), fetchSched: () => fetchSchedule(WARRIORS_CFG), fetchStand: () => fetchStandings(WARRIORS_CFG),
    fetchRoster: (lastId) => fetchRosterAndStats(lastId, WARRIORS_CFG),
    fetchMarkets: collectAndGetWarriorsMarkets, fetchVideos: fetchWarriorsVideos, fetchPodcasts: fetchWarriorsPodcasts,
    fetchSocials: fetchWarriorsSocials, fetchNews: fetchWarriorsNews, fetchCap: getOrSeedWarriorsCap,
    widget: { name: 'Golden State Warriors', shortName: 'Warriors', abbr: 'GS', sport: 'NBA', accent: '#fdb927', logo: 'https://a.espncdn.com/i/teamlogos/nba/500/gs.png', boardField: 'teamGame' }
  },
  {
    key: 'lions', prefix: '/api/lions', sport: 'nfl',
    cacheKeys: { team: 'lions_team', board: 'lions_scoreboard', sched: 'lions_schedule', stand: 'lions_standings', roster: 'lions_roster', markets: 'lions_markets', videos: 'lions_videos', podcasts: 'lions_podcasts', socials: 'lions_socials', news: 'lions_news', cap: 'cap_lions' },
    fetchTeam: fetchLionsTeamInfo, fetchBoard: fetchLionsScoreboard, fetchSched: fetchLionsSchedule, fetchStand: fetchNflStandings,
    fetchRoster: () => fetchLionsRosterAndStats(),
    fetchMarkets: collectAndGetLionsMarkets, fetchVideos: fetchLionsVideos, fetchPodcasts: fetchLionsPodcasts,
    fetchSocials: fetchLionsSocials, fetchNews: fetchLionsNews, fetchCap: getOrSeedLionsCapAssets,
    widget: { name: 'Detroit Lions', shortName: 'Lions', abbr: 'DET', sport: 'NFL', accent: '#1898e0', logo: 'https://a.espncdn.com/i/teamlogos/nfl/500/det.png', boardField: 'lionsGame' }
  },
  {
    key: 'niners', prefix: '/api/niners', sport: 'nfl',
    cacheKeys: { team: 'sf_team', board: 'sf_scoreboard', sched: 'sf_schedule', stand: 'sf_standings', roster: 'sf_roster', markets: 'sf_markets', videos: 'sf_videos', podcasts: 'sf_podcasts', socials: 'sf_socials', news: 'sf_news', cap: 'cap_niners' },
    fetchTeam: () => fetchLionsTeamInfo(NINERS_CFG), fetchBoard: () => fetchLionsScoreboard(NINERS_CFG), fetchSched: () => fetchLionsSchedule(NINERS_CFG), fetchStand: () => fetchNflStandings(NINERS_CFG),
    fetchRoster: () => fetchLionsRosterAndStats(NINERS_CFG),
    fetchMarkets: collectAndGetNinersMarkets, fetchVideos: fetchNinersVideos, fetchPodcasts: fetchNinersPodcasts,
    fetchSocials: fetchNinersSocials, fetchNews: fetchNinersNews, fetchCap: getOrSeedNinersCap,
    widget: { name: 'San Francisco 49ers', shortName: '49ers', abbr: 'SF', sport: 'NFL', accent: '#d4af37', logo: 'https://a.espncdn.com/i/teamlogos/nfl/500/sf.png', boardField: 'teamGame' }
  }
];
const ESPN_CURATED_BY_KEY = new Map(ESPN_CURATED_TEAMS.map((t) => [t.key, t]));

async function preloadHubSnapshots(teamKeys) {
  const missing = [];
  for (const key of (teamKeys || [])) {
    const cfg = ESPN_CURATED_BY_KEY.get(key);
    if (cfg) {
      const ck = cfg.cacheKeys;
      for (const k of [ck.team, ck.board, ck.sched, ck.stand, ck.news]) {
        if (!cache.has(k)) missing.push(k);
      }
    } else if (key === 'manutd' && !cache.has('hub_manutd')) missing.push('hub_manutd');
    else if (key === 'india' && !cache.has('hub_india')) missing.push('hub_india');
    else if (key === 'srh' && !cache.has('hub_srh')) missing.push('hub_srh');
  }
  if (!missing.length) return;
  const snaps = await getFeedSnapshotsBatch(missing);
  const now = Date.now();
  for (const [k, snap] of Object.entries(snaps)) {
    if (!snap?.payload || !hasUsefulContent(k, snap.payload) || cache.has(k)) continue;
    const updatedMs = snap.updatedAt ? new Date(snap.updatedAt).getTime() : 0;
    const snapAge = Number.isFinite(updatedMs) && updatedMs > 0 ? (now - updatedMs) : Infinity;
    if (snapAge < COLD_SNAPSHOT_MAX_AGE_MS) {
      cache.set(k, { data: snap.payload, fetchedAt: now - snapAge });
    }
  }
}

async function fetchCuratedHubSlice(key, force) {
  const cfg = ESPN_CURATED_BY_KEY.get(key);
  if (cfg) {
    const ck = cfg.cacheKeys;
    const [team, scoreboard, schedule, standings, news] = await Promise.all([
      getCachedSection(ck.team, 90000, cfg.fetchTeam, true, force).catch(() => null),
      getCachedSection(ck.board, 30000, cfg.fetchBoard, true, force).catch(() => null),
      getCachedSection(ck.sched, 120000, cfg.fetchSched, true, force).catch(() => null),
      getCachedSection(ck.stand, 240000, cfg.fetchStand, true, force).catch(() => null),
      getCachedSection(ck.news, 240000, cfg.fetchNews, true, force).catch(() => null)
    ]);
    return { key, data: { team, scoreboard, schedule, standings, topNews: news?.articles || [] } };
  }
  if (key === 'manutd') return { key, data: await getCachedSection('hub_manutd', 60000, fetchManUtdSummary, true, force).catch(() => null) };
  if (key === 'india') return { key, data: await getCachedSection('hub_india', 300000, fetchIndiaCricketSummary, true, force).catch(() => null) };
  if (key === 'srh') return { key, data: await getCachedSection('hub_srh', 300000, fetchSrhSummary, true, force).catch(() => null) };
  return null;
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, teams: DEFAULT_TEAM_KEYS, timestamp: new Date().toISOString() });
});

// ================= 2x2 HOME SCREEN WIDGET LIVE FEED =================
function fmtWidgetSportsTeam({ key, name, shortName, abbr, sport, accent, logo, record, boardGame, nextGame, lastGame }) {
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
}

async function buildWidgetEntryForCurated(key, force) {
  const cfg = ESPN_CURATED_BY_KEY.get(key);
  if (cfg) {
    const ck = cfg.cacheKeys;
    const [team, board, sched] = await Promise.all([
      getCachedSection(ck.team, 90000, cfg.fetchTeam, true, force).catch(() => null),
      getCachedSection(ck.board, 25000, cfg.fetchBoard, false, force).catch(() => null),
      getCachedSection(ck.sched, 120000, cfg.fetchSched, true, force).catch(() => null)
    ]);
    return fmtWidgetSportsTeam({
      key, ...cfg.widget,
      logo: team?.logo || cfg.widget.logo,
      record: team?.record || '',
      boardGame: board?.[cfg.widget.boardField],
      nextGame: sched?.nextGame,
      lastGame: sched?.lastGame
    });
  }
  if (key === 'manutd') {
    const [mTeam, mBoard, mSched] = await Promise.all([
      getCachedSection('mufc_team', 120000, fetchManUtdTeamInfo, true, force).catch(() => null),
      getCachedSection('mufc_board', 30000, fetchEplScoreboard, false, force).catch(() => null),
      getCachedSection('mufc_sched', 60000, fetchManUtdSchedule, true, force).catch(() => null)
    ]);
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
    return fmtWidgetSportsTeam({
      key: 'manutd', name: 'Manchester United', shortName: 'Man Utd', abbr: 'MUN', sport: 'EPL',
      accent: '#ef4444', logo: mTeam?.logo || 'https://a.espncdn.com/i/teamlogos/soccer/500/360.png',
      record: mTeam?.record || 'Premier League', boardGame: mLive, nextGame: mSched?.nextGame, lastGame: mSched?.lastGame
    });
  }
  if (key === 'india' || key === 'srh') {
    const isInd = key === 'india';
    const sched = await getCachedSection(isInd ? 'ind_sched' : 'srh_sched', 45000, isInd ? fetchIndiaSchedule : fetchSrhSchedule, true, force).catch(() => null);
    const liveM = sched?.liveMatches?.[0] || null;
    return {
      key,
      name: isInd ? "India Men's Cricket" : 'Sunrisers Hyderabad',
      shortName: isInd ? 'India' : 'Sunrisers',
      abbr: isInd ? 'IND' : 'SRH',
      sport: isInd ? 'CRICKET' : 'IPL',
      accent: isInd ? '#3b82f6' : '#f97316',
      logo: isInd ? 'https://a.espncdn.com/i/teamlogos/cricket/500/6.png' : '/srh-logo.svg',
      record: isInd
        ? (sched?.iccRankings ? `T20I ${sched.iccRankings.t20i} · ODI ${sched.iccRankings.odi}` : 'Team India')
        : 'IPL 2026: 3rd (9-5)',
      isLive: Boolean(liveM),
      live: liveM ? {
        summary: liveM.scoreLine || liveM.matchLabel || (isInd ? 'India Live' : 'SRH Live'),
        statusDetail: liveM.status || `${liveM.format || (isInd ? 'CRICKET' : 'IPL')} · LIVE`,
        link: liveM.cricbuzzUrl || `/?team=${key}`
      } : null,
      next: sched?.nextMatch ? {
        label: sched.nextMatch.matchLabel || (isInd ? `vs ${sched.nextMatch.opponent}` : 'IPL 2027 Opener'),
        opponent: sched.nextMatch.opponent || (isInd ? '' : 'IPL 2027'),
        opponentAbbr: sched.nextMatch.opponentShort || (sched.nextMatch.opponent || (isInd ? '' : 'IPL')).slice(0, 3).toUpperCase(),
        opponentLogo: '',
        isHome: true,
        date: sched.nextMatch.date || '',
        broadcast: sched.nextMatch.broadcast || ''
      } : null,
      last: sched?.lastMatch ? {
        result: sched.lastMatch.scoreLine || sched.lastMatch.result || sched.lastMatch.status || 'Final',
        opponentAbbr: sched.lastMatch.opponentShort || (sched.lastMatch.opponent || '').slice(0, 3).toUpperCase(),
        isHome: true
      } : null,
      deepLink: `/?team=${key}`
    };
  }
  return null;
}

app.get('/api/widget', async (req, res) => {
  res.set('Access-Control-Allow-Origin', '*');
  try {
    const force = req.query.refresh === '1';
    const liveOnly = req.query.liveOnly === '1' || req.query.liveOnly === 'true';
    const requestedKeys = parseTeamQuery(req.query.teams || req.query.team, DEFAULT_TEAM_KEYS);
    const curatedSet = new Set(DEFAULT_TEAM_KEYS);

    let teams = (await Promise.all(requestedKeys.map(async (k) => {
      if (curatedSet.has(k)) return buildWidgetEntryForCurated(k, force);
      const meta = await resolveTeam(k).catch(() => null);
      if (!meta) return null;
      const ov = await getCachedSection(`dyn_${meta.key}_overview`, 90000, () => fetchDynamicTeamOverview(meta), false, force).catch(() => null);
      return ov ? buildWidgetEntryForDynamicTeam(meta, ov) : null;
    }))).filter(Boolean);

    teams.sort((a, b) => {
      if (a.isLive !== b.isLive) return a.isLive ? -1 : 1;
      const ta = a.next?.date ? new Date(a.next.date).getTime() : Infinity;
      const tb = b.next?.date ? new Date(b.next.date).getTime() : Infinity;
      return ta - tb;
    });

    const totalTeams = teams.length;
    const liveCount = teams.filter((t) => t.isLive).length;
    if (liveOnly) teams = teams.filter((t) => t.isLive);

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
    const rawTeams = parseTeamQuery(req.query.teams, DEFAULT_TEAM_KEYS);
    const curatedSet = new Set(DEFAULT_TEAM_KEYS);
    const wantedCurated = rawTeams.filter((k) => curatedSet.has(k));
    const wantedDynamic = rawTeams.filter((k) => !curatedSet.has(k));
    if (!force && wantedCurated.length) {
      await preloadHubSnapshots(wantedCurated).catch(() => {});
    }

    const [curatedParts, dynamicParts] = await Promise.all([
      Promise.all(wantedCurated.map((k) => fetchCuratedHubSlice(k, force))),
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

    if (!wantedDynamic.length && wantedCurated.length === DEFAULT_TEAM_KEYS.length) {
      Object.values(curatedHub.teams).forEach((t) => { if (t) t.hasFullCorner = true; });
      return res.json({ teamKeys: rawTeams, ...curatedHub, serverTime: new Date().toISOString() });
    }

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
app.get('/api/hub/videos', async (req, res) => {
  try {
    const force = req.query.refresh === '1';
    const keys = parseTeamQuery(req.query.teams, DEFAULT_TEAM_KEYS);

    const parts = (await Promise.all(keys.map(async (key) => {
      const curated = CURATED_VIDEO_FEEDS[key];
      if (curated) {
        const data = await getCachedSection(curated.key, 360000, curated.fn, true, force).catch(() => null);
        return { key, name: CURATED_SHORT_NAMES[key], data };
      }
      const meta = await resolveTeam(key).catch(() => null);
      if (!meta) return null;
      const data = await getCachedSection(`dyn_${meta.key}_videos`, 360000, () => fetchGenericTeamVideos(meta), false, force).catch(() => null);
      return { key: meta.key, name: meta.shortName || meta.name, data };
    }))).filter(Boolean);

    const seenIds = new Set();
    const merged = [];
    for (const p of parts) {
      for (const v of (Array.isArray(p.data?.videos) ? p.data.videos : []).slice(0, 14)) {
        if (!v?.videoId || seenIds.has(v.videoId)) continue;
        seenIds.add(v.videoId);
        merged.push({ ...v, teamKey: p.key, teamLabel: CURATED_SHORT_NAMES[p.key] || p.name });
      }
    }

    res.json({ teamKeys: keys, videos: curateHubVideos(merged, 72), updatedAt: new Date().toISOString() });
  } catch (err) {
    res.status(502).json({ error: 'Failed to load combined videos.', detail: err.message });
  }
});

app.get('/api/hub/podcasts', async (req, res) => {
  try {
    const force = req.query.refresh === '1';
    const keys = parseTeamQuery(req.query.teams, DEFAULT_TEAM_KEYS);

    const parts = (await Promise.all(keys.map(async (key) => {
      const curated = CURATED_PODCAST_FEEDS[key];
      if (curated) {
        const data = await getCachedSection(curated.key, 600000, curated.fn, true, force).catch(() => null);
        return { key, name: CURATED_SHORT_NAMES[key], data };
      }
      const meta = await resolveTeam(key).catch(() => null);
      if (!meta) return null;
      const data = await getCachedSection(`dyn_${meta.key}_podcasts`, 600000, () => fetchGenericTeamPodcasts(meta), false, force).catch(() => null);
      return { key: meta.key, name: meta.shortName || meta.name, data };
    }))).filter(Boolean);

    const seen = new Set();
    const teamEpisodes = [];
    const nationalMentions = [];

    for (const p of parts) {
      for (const ep of (p.data?.pistonsEpisodes || p.data?.teamEpisodes || []).slice(0, 6)) {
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

// ================= NBA & NFL CURATED TEAMS (PISTONS, WARRIORS, LIONS, 49ERS) =================
for (const cfg of ESPN_CURATED_TEAMS) {
  const { key, prefix, sport, cacheKeys: ck } = cfg;

  app.get(`${prefix}/overview`, async (req, res) => {
    try {
      const f = req.query.refresh === '1';
      const [team, scoreboard, schedule, standings, news] = await Promise.all([
        getCachedSection(ck.team, 90000, cfg.fetchTeam, true, f).catch(() => null),
        getCachedSection(ck.board, 30000, cfg.fetchBoard, false, f).catch(() => null),
        getCachedSection(ck.sched, 120000, cfg.fetchSched, true, f).catch(() => null),
        getCachedSection(ck.stand, 240000, cfg.fetchStand, true, f).catch(() => null),
        getCachedSection(ck.news, 240000, cfg.fetchNews, true, f).catch(() => null)
      ]);
      res.json({ team, scoreboard, schedule, standings, topNews: (news?.articles || []).slice(0, 8), serverTime: new Date().toISOString() });
    } catch (err) { res.status(502).json({ error: err.message }); }
  });

  app.get(`${prefix}/schedule`, async (req, res) => {
    try {
      const f = req.query.refresh === '1';
      const [team, scoreboard, schedule] = await Promise.all([
        getCachedSection(ck.team, 90000, cfg.fetchTeam, true, f),
        getCachedSection(ck.board, 30000, cfg.fetchBoard, false, f),
        getCachedSection(ck.sched, 120000, cfg.fetchSched, true, f)
      ]);
      res.json({ team, scoreboard, schedule });
    } catch (err) { res.status(502).json({ error: err.message }); }
  });

  cachedGet(`${prefix}/standings`, ck.stand, 240000, cfg.fetchStand, true);

  app.get(`${prefix}/roster`, async (req, res) => {
    try {
      const f = req.query.refresh === '1';
      const sched = await getCachedSection(ck.sched, 120000, cfg.fetchSched, true, false).catch(() => null);
      const data = await getCachedSection(ck.roster, 300000, () => cfg.fetchRoster(sched?.lastGame?.id || null), true, f);
      const oppId = sched?.nextGame?.opponent?.id || null;
      const nextOpponentInjuries = oppId && data.allTeamInjuries?.[String(oppId)] ? data.allTeamInjuries[String(oppId)] : null;
      const nextOpponent = sched?.nextGame?.opponent || null;
      if (sport === 'nba') {
        res.json({
          players: data.players, projectedStarters: data.projectedStarters, pistonsInjuries: data.pistonsInjuries,
          nextOpponentInjuries, nextOpponent, teamFourFactors: data.teamFourFactors, updatedAt: data.updatedAt
        });
      } else {
        res.json({
          rosterCount: data.rosterCount, featuredStars: data.featuredStars, stats: data.stats, lionsInjuries: data.lionsInjuries,
          nextOpponentInjuries, nextOpponent, teamProfile: data.teamProfile, updatedAt: data.updatedAt
        });
      }
    } catch (err) { res.status(502).json({ error: err.message }); }
  });

  app.get(`${prefix}/markets`, async (req, res) => {
    try {
      const f = req.query.refresh === '1';
      const [sched, board] = await Promise.all([
        getCachedSection(ck.sched, 120000, cfg.fetchSched, true, false).catch(() => null),
        getCachedSection(ck.board, 30000, cfg.fetchBoard, false, false).catch(() => null)
      ]);
      res.json(await getCachedSection(ck.markets, 240000, () => cfg.fetchMarkets(sched, board), true, f));
    } catch (err) { res.status(502).json({ error: err.message }); }
  });

  cachedGet(`${prefix}/videos`, ck.videos, 360000, cfg.fetchVideos, true);
  cachedGet(`${prefix}/podcasts`, ck.podcasts, 600000, cfg.fetchPodcasts, true);
  cachedGet(`${prefix}/socials`, ck.socials, 240000, () => withBeatWire(key, cfg.fetchSocials), true);
  cachedGet(`${prefix}/news`, ck.news, 240000, cfg.fetchNews, true);
  cachedGet(`${prefix}/cap`, ck.cap, 1800000, cfg.fetchCap, false);
}

app.get('/api/game/:eventId', async (req, res) => {
  const id = String(req.params.eventId || '').replace(/[^0-9]/g, '');
  if (!id) return res.status(400).json({ error: 'Invalid ID' });
  try { res.json(await getCachedSection(`game_${id}`, 30000, () => fetchGameSummary(id), false, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});

app.get('/api/lions/game/:eventId', async (req, res) => {
  const id = String(req.params.eventId || '').replace(/[^0-9]/g, '');
  if (!id) return res.status(400).json({ error: 'Invalid ID' });
  try { res.json(await getCachedSection(`lions_game_${id}`, 30000, () => fetchLionsGameSummary(id), false, req.query.refresh === '1')); }
  catch (err) { res.status(502).json({ error: err.message }); }
});

// ================= MANCHESTER UNITED =================
app.get('/api/manutd/overview', async (req, res) => {
  try {
    const f = req.query.refresh === '1';
    const [team, scoreboard, schedule, standings, news] = await Promise.all([
      getCachedSection('mufc_team', 120000, fetchManUtdTeamInfo, true, f).catch(() => null),
      getCachedSection('mufc_board', 45000, fetchEplScoreboard, false, f).catch(() => null),
      getCachedSection('mufc_sched', 60000, fetchManUtdSchedule, true, f).catch(() => null),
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

cachedGet('/api/manutd/roster', 'mufc_roster', 300000, fetchManUtdRosterAndStats, true);
app.get('/api/manutd/markets', async (req, res) => {
  try {
    const f = req.query.refresh === '1';
    const sched = await getCachedSection('mufc_sched', 60000, fetchManUtdSchedule, true, false).catch(() => null);
    res.json(await getCachedSection('mufc_markets', 240000, () => collectAndGetManUtdMarkets(sched), true, f));
  } catch (err) { res.status(502).json({ error: err.message }); }
});
cachedGet('/api/manutd/videos', 'mufc_videos', 360000, fetchManUtdVideos, true);
cachedGet('/api/manutd/podcasts', 'mufc_podcasts', 600000, fetchManUtdPodcasts, true);
cachedGet('/api/manutd/socials', 'mufc_socials', 240000, () => withBeatWire('manutd', fetchManUtdSocials), true);
cachedGet('/api/manutd/news', 'mufc_news', 240000, fetchManUtdNews, true);
cachedGet('/api/manutd/cap', 'cap_manutd', 1800000, getOrSeedManUtdCap, false);

// ================= INDIA MEN'S CRICKET & SUNRISERS HYDERABAD =================
const CRICKET_CURATED = [
  {
    key: 'india', prefix: '/api/india', ck: 'ind', capKey: 'cap_india', capField: 'contracts',
    fetchSched: fetchIndiaSchedule, fetchNews: fetchIndiaNews, fetchCap: getOrSeedIndiaContracts,
    fetchMarkets: fetchIndiaMarkets, fetchVideos: fetchIndiaVideos, fetchPodcasts: fetchIndiaPodcasts, fetchSocials: fetchIndiaSocials
  },
  {
    key: 'srh', prefix: '/api/srh', ck: 'srh', capKey: 'cap_srh', capField: 'assets',
    fetchSched: fetchSrhSchedule, fetchNews: fetchSrhNews, fetchCap: getOrSeedSrhAssets,
    fetchMarkets: fetchSrhMarkets, fetchVideos: fetchSrhVideos, fetchPodcasts: fetchSrhPodcasts, fetchSocials: fetchSrhSocials
  }
];

for (const c of CRICKET_CURATED) {
  app.get(`${c.prefix}/overview`, async (req, res) => {
    try {
      const f = req.query.refresh === '1';
      const [schedule, news, cap] = await Promise.all([
        getCachedSection(`${c.ck}_sched`, 90000, c.fetchSched, true, f).catch(() => null),
        getCachedSection(`${c.ck}_news`, 240000, c.fetchNews, true, f).catch(() => null),
        getCachedSection(c.capKey, 1800000, c.fetchCap, false, f).catch(() => null)
      ]);
      res.json({ schedule, [c.capField]: cap, topNews: (news?.articles || []).slice(0, 8), serverTime: new Date().toISOString() });
    } catch (err) { res.status(502).json({ error: err.message }); }
  });
  cachedGet(`${c.prefix}/markets`, `${c.ck}_markets`, 240000, c.fetchMarkets, true);
  cachedGet(`${c.prefix}/videos`, `${c.ck}_videos`, 360000, c.fetchVideos, true);
  cachedGet(`${c.prefix}/podcasts`, `${c.ck}_podcasts`, 600000, c.fetchPodcasts, true);
  cachedGet(`${c.prefix}/socials`, `${c.ck}_socials`, 240000, () => withBeatWire(c.key, c.fetchSocials), true);
  cachedGet(`${c.prefix}/news`, `${c.ck}_news`, 240000, c.fetchNews, true);
  cachedGet(`${c.prefix}/cap`, c.capKey, 1800000, c.fetchCap, false);
}

// ================= DYNAMIC TEAM ENDPOINTS (ANY CATALOG TEAM) =================
function dynamicTeamGet(section, ttlMs, fetcherFactory) {
  app.get(`/api/team/:key/${section}`, async (req, res) => {
    try {
      const team = await resolveTeam(req.params.key);
      if (!team) return res.status(404).json({ error: 'Unknown team' });
      const force = req.query.refresh === '1';
      res.json(await getCachedSection(`dyn_${team.key}_${section}`, ttlMs, () => fetcherFactory(team), false, force));
    } catch (err) { res.status(502).json({ error: err.message }); }
  });
}

dynamicTeamGet('overview', 120000, (team) => fetchDynamicTeamOverview(team));
dynamicTeamGet('roster', 300000, async (team) => {
  const ov = await getCachedSection(`dyn_${team.key}_overview`, 120000, () => fetchDynamicTeamOverview(team), false, false).catch(() => null);
  return fetchDynamicTeamRoster(team, ov?.schedule?.lastGame?.id || null);
});
dynamicTeamGet('markets', 240000, async (team) => {
  const ov = await getCachedSection(`dyn_${team.key}_overview`, 120000, () => fetchDynamicTeamOverview(team), false, false).catch(() => null);
  return fetchGenericTeamMarkets(team, ov?.schedule || null);
});
dynamicTeamGet('videos', 360000, (team) => fetchGenericTeamVideos(team));
dynamicTeamGet('podcasts', 600000, (team) => fetchGenericTeamPodcasts(team));
dynamicTeamGet('socials', 240000, (team) => fetchGenericTeamSocials(team));
dynamicTeamGet('news', 240000, (team) => fetchGenericTeamNews(team));

// ================= CRICKET FULL SCORECARD (INDIA & SRH) =================
app.get('/api/cricket/scorecard/:matchId', async (req, res) => {
  const id = String(req.params.matchId || '').replace(/[^0-9]/g, '');
  if (!id) return res.status(400).json({ error: 'Invalid cricket match ID' });
  try {
    res.json(await getCachedSection(`cricket_sc_${id}`, 30000, () => fetchCricketScorecard(id), false, req.query.refresh === '1'));
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

// ================= FIRST-PARTY ANALYTICS & OWNER DASHBOARD =================
app.get('/api/auth-config', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  try { res.json(getPublicAuthConfig()); }
  catch { res.status(500).json({ error: 'Firebase Web config unavailable.' }); }
});

app.post('/api/analytics/event', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const out = await recordAnalyticsEvent(req.body || {});
    res.status(out.accepted ? 202 : 400).json(out);
  } catch {
    res.status(500).json({ accepted: false });
  }
});

app.get('/api/analytics/summary', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    await verifyOwnerRequest(req);
    res.json(await getAnalyticsSummary(Number(req.query.days) || 14, req.query.excludeIgnored === '1'));
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message || 'Analytics unavailable.' });
  }
});

app.post('/api/analytics/visitor/:visitorId', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    await verifyOwnerRequest(req);
    res.json(await updateVisitorMeta(req.params.visitorId, req.body || {}));
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message || 'Update failed.' });
  }
});

app.get('/analytics', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.sendFile(path.join(__dirname, 'public', 'analytics.html'));
});
app.get('/widget', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'widget.html')));
app.get('/guide', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'guide.html')));
app.get('*', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

// On Cloud Run (request-based CPU), background timers between HTTP requests run with throttled CPU
// and cause upstream fetches to time out. Keep all data fresh on-demand during active HTTP requests.
initFirestore();

const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';
app.listen(PORT, HOST, () => {
  console.log(`SportsHub listening at http://localhost:${PORT}`);
  preloadHubSnapshots(DEFAULT_TEAM_KEYS).catch(() => {});
});
