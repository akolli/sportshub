// Live ESPN NBA Data Engine (parameterized; defaults to Detroit Pistons, Team ID: 8)
const PISTONS_ID = '8';
const PISTONS_ABBR = 'DET';
const DEFAULT_NBA_CFG = {
  id: PISTONS_ID,
  abbr: PISTONS_ABBR,
  name: 'Detroit Pistons',
  shortName: 'Pistons',
  logo: 'https://a.espncdn.com/i/teamlogos/nba/500/det.png',
  fallbackBroadcast: 'FanDuel Sports Network Detroit',
  radio: '97.1 The Ticket (WXYT-FM)',
  keyword: 'pistons',
  conference: 'east'
};
const UA = 'Mozilla/5.0 (compatible; SportsHub/1.0)';

async function fetchJson(url, timeoutMs = 9000) {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: 'application/json' },
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

function safeNum(val, fallback = 0) {
  if (val === null || val === undefined || val === '') return fallback;
  const cleaned = typeof val === 'string' ? val.replace(/,/g, '').trim() : val;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
}

function americanToImpliedProb(ml) {
  const n = Number(ml);
  if (!Number.isFinite(n) || n === 0) return null;
  if (n < 0) return Number(((-n / (-n + 100)) * 100).toFixed(1));
  return Number(((100 / (n + 100)) * 100).toFixed(1));
}

function extractBroadcasts(comp, fallbackBroadcast = DEFAULT_NBA_CFG.fallbackBroadcast) {
  const names = new Set();
  for (const b of comp?.broadcasts || []) {
    for (const n of b?.names || []) {
      if (n) names.add(n);
    }
    if (b?.media?.shortName) names.add(b.media.shortName);
  }
  for (const gb of comp?.geoBroadcasts || []) {
    if (gb?.media?.shortName) names.add(gb.media.shortName);
  }
  const list = Array.from(names);
  if (list.length === 0) list.push(fallbackBroadcast);
  return list;
}

function daysBetweenDates(isoA, isoB) {
  const dA = new Date(isoA);
  const dB = new Date(isoB);
  // Compare Eastern-like local calendar dates (UTC-5 approximation)
  const dayA = Math.floor((dA.getTime() - 5 * 3600 * 1000) / (24 * 3600 * 1000));
  const dayB = Math.floor((dB.getTime() - 5 * 3600 * 1000) / (24 * 3600 * 1000));
  return Math.max(0, dayB - dayA - 1);
}

async function fetchTeamInfo(cfg = DEFAULT_NBA_CFG) {
  const c = { ...DEFAULT_NBA_CFG, ...cfg };
  const data = await fetchJson(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/${c.id}`);
  const t = data?.team || {};
  const records = {};
  for (const item of t?.record?.items || []) {
    records[item.type || item.description || 'total'] = item.summary;
    if (item.stats) {
      for (const s of item.stats) {
        records[`stat_${s.name}`] = s.value;
      }
    }
  }
  return {
    id: t.id || c.id,
    name: t.displayName || c.name,
    shortName: t.shortDisplayName || c.shortName,
    abbreviation: t.abbreviation || c.abbr,
    logo: t.logos?.[0]?.href || c.logo,
    record: records.total || t?.record?.items?.[0]?.summary || '',
    homeRecord: records.home || '',
    awayRecord: records.road || records.away || '',
    standingSummary: t.standingSummary || '',
    nextEvent: t.nextEvent?.[0] || null,
    avgPointsFor: safeNum(records.stat_avgPointsFor, 0),
    avgPointsAgainst: safeNum(records.stat_avgPointsAgainst, 0),
    differential: safeNum(records.stat_differential, 0),
    streak: safeNum(records.stat_streak, 0)
  };
}

async function fetchScoreboard(cfg = DEFAULT_NBA_CFG) {
  const c = { ...DEFAULT_NBA_CFG, ...cfg };
  const data = await fetchJson('https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard');
  const events = data?.events || [];
  let teamGame = null;
  const leagueGames = [];

  for (const ev of events) {
    const comp = ev.competitions?.[0];
    if (!comp) continue;
    const home = comp.competitors?.find((x) => x.homeAway === 'home');
    const away = comp.competitors?.find((x) => x.homeAway === 'away');
    if (!home || !away) continue;

    const state = ev.status?.type?.state || 'pre'; // pre | in | post
    const oddsRaw = comp.odds?.[0] || null;
    const parsedGame = {
      id: ev.id,
      name: ev.name,
      shortName: ev.shortName,
      date: ev.date,
      state,
      completed: Boolean(ev.status?.type?.completed),
      statusDetail: ev.status?.type?.shortDetail || ev.status?.type?.detail || '',
      period: ev.status?.period || 0,
      clock: ev.status?.displayClock || '',
      venue: comp.venue?.fullName || '',
      city: comp.venue?.address?.city || '',
      broadcasts: extractBroadcasts(comp, c.fallbackBroadcast),
      radio: c.radio,
      home: {
        id: home.team?.id,
        abbr: home.team?.abbreviation,
        name: home.team?.displayName,
        shortName: home.team?.shortDisplayName,
        logo: home.team?.logo,
        score: home.score ?? '',
        record: home.records?.[0]?.summary || '',
        winner: Boolean(home.winner),
        linescores: (home.linescores || []).map((l) => l.value)
      },
      away: {
        id: away.team?.id,
        abbr: away.team?.abbreviation,
        name: away.team?.displayName,
        shortName: away.team?.shortDisplayName,
        logo: away.team?.logo,
        score: away.score ?? '',
        record: away.records?.[0]?.summary || '',
        winner: Boolean(away.winner),
        linescores: (away.linescores || []).map((l) => l.value)
      },
      odds: oddsRaw ? {
        provider: oddsRaw.provider?.name || 'ESPN BET',
        details: oddsRaw.details || '',
        overUnder: oddsRaw.overUnder ?? null,
        spread: oddsRaw.spread ?? null,
        homeMoneyLine: oddsRaw.homeTeamOdds?.moneyLine ?? null,
        awayMoneyLine: oddsRaw.awayTeamOdds?.moneyLine ?? null,
        homeSpreadOpen: oddsRaw.homeTeamOdds?.open?.pointSpread?.american ?? null,
        awaySpreadOpen: oddsRaw.awayTeamOdds?.open?.pointSpread?.american ?? null
      } : null,
      situation: comp.situation ? {
        lastPlay: comp.situation.lastPlay?.text || ''
      } : null
    };

    leagueGames.push(parsedGame);
    if (String(home.team?.id) === String(c.id) || String(away.team?.id) === String(c.id)) {
      teamGame = parsedGame;
    }
  }

  return { pistonsGame: teamGame, teamGame, leagueGames, updatedAt: new Date().toISOString() };
}

async function fetchSchedule(cfg = DEFAULT_NBA_CFG) {
  const c = { ...DEFAULT_NBA_CFG, ...cfg };
  const data = await fetchJson(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/${c.id}/schedule`);
  const events = data?.events || [];
  const games = [];

  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    const comp = ev.competitions?.[0];
    if (!comp) continue;
    const det = comp.competitors?.find((x) => String(x.team?.id) === String(c.id) || x.team?.abbreviation === c.abbr);
    const opp = comp.competitors?.find((x) => x !== det);
    if (!det || !opp) continue;

    const state = comp.status?.type?.state || ev.status?.type?.state || 'pre';
    const completed = Boolean(comp.status?.type?.completed || ev.status?.type?.completed);
    const detScore = typeof det.score === 'object' ? det.score?.displayValue : det.score;
    const oppScore = typeof opp.score === 'object' ? opp.score?.displayValue : opp.score;
    const restDays = i > 0 ? daysBetweenDates(events[i - 1].date, ev.date) : null;
    const isB2B = restDays === 0;

    games.push({
      id: ev.id,
      date: ev.date,
      name: ev.name,
      shortName: ev.shortName,
      isHome: det.homeAway === 'home',
      state,
      completed,
      statusDetail: comp.status?.type?.shortDetail || '',
      venue: comp.venue?.fullName || '',
      broadcasts: extractBroadcasts(comp, c.fallbackBroadcast),
      radio: c.radio,
      restDays,
      isB2B,
      detScore: detScore !== undefined && detScore !== null ? String(detScore) : '',
      oppScore: oppScore !== undefined && oppScore !== null ? String(oppScore) : '',
      won: completed ? Boolean(det.winner) : null,
      resultText: completed ? `${det.winner ? 'W' : 'L'} ${detScore}-${oppScore}` : '',
      opponent: {
        id: opp.team?.id || '',
        abbr: opp.team?.abbreviation || '',
        name: opp.team?.displayName || opp.team?.shortDisplayName || '',
        shortName: opp.team?.shortDisplayName || opp.team?.abbreviation || '',
        logo: opp.team?.logos?.[0]?.href || opp.team?.logo || ''
      }
    });
  }

  const completedGames = games.filter((g) => g.completed);
  const liveGames = games.filter((g) => g.state === 'in');
  const upcomingGames = games.filter((g) => !g.completed && g.state !== 'in');

  // Compute last-10 and current streak from completed games
  const last10 = completedGames.slice(-10);
  const last10Wins = last10.filter((g) => g.won).length;
  const last10Losses = last10.length - last10Wins;

  return {
    season: data?.season?.displayName || '2026-27',
    totalGames: games.length,
    liveGame: liveGames[0] || null,
    nextGame: upcomingGames[0] || null,
    lastGame: completedGames[completedGames.length - 1] || null,
    recentGames: completedGames.slice(-12).reverse(),
    upcomingGames: upcomingGames.slice(0, 15),
    last10: `${last10Wins}-${last10Losses}`,
    updatedAt: new Date().toISOString()
  };
}

function parseShootingSplit(val) {
  if (!val || typeof val !== 'string' || !val.includes('-')) return [0, 0];
  const [m, a] = val.split('-').map((x) => safeNum(x, 0));
  return [m, a];
}

function computeGameScore({ pts, fgm, fga, ftm, fta, oreb, dreb, stl, ast, blk, pf, to }) {
  return Number((
    pts + 0.4 * fgm - 0.7 * fga - 0.4 * (fta - ftm) +
    0.7 * oreb + 0.3 * dreb + stl + 0.7 * ast + 0.7 * blk - 0.4 * pf - to
  ).toFixed(1));
}

function parseBoxScoreTeam(teamBlock) {
  const labels = teamBlock?.statistics?.[0]?.labels || [];
  const athletes = teamBlock?.statistics?.[0]?.athletes || [];
  const idx = {};
  labels.forEach((l, i) => { idx[l.toUpperCase()] = i; });

  const players = athletes.map((a) => {
    const s = a.stats || [];
    const get = (k) => (idx[k] !== undefined ? (s[idx[k]] ?? '') : '');
    const [fgm, fga] = parseShootingSplit(get('FG'));
    const [tpm, tpa] = parseShootingSplit(get('3PT'));
    const [ftm, fta] = parseShootingSplit(get('FT'));
    const pts = safeNum(get('PTS'), 0);
    const oreb = safeNum(get('OREB'), 0);
    const dreb = safeNum(get('DREB'), 0);
    const reb = safeNum(get('REB'), oreb + dreb);
    const ast = safeNum(get('AST'), 0);
    const stl = safeNum(get('STL'), 0);
    const blk = safeNum(get('BLK'), 0);
    const to = safeNum(get('TO'), 0);
    const pf = safeNum(get('PF'), 0);
    const tsa = fga + 0.44 * fta;
    const tsPct = tsa > 0 ? Number(((pts / (2 * tsa)) * 100).toFixed(1)) : 0;
    const gmSc = a.didNotPlay ? null : computeGameScore({ pts, fgm, fga, ftm, fta, oreb, dreb, stl, ast, blk, pf, to });

    return {
      id: a.athlete?.id || '',
      name: a.athlete?.displayName || '',
      shortName: a.athlete?.shortName || a.athlete?.displayName || '',
      jersey: a.athlete?.jersey || '',
      position: a.athlete?.position?.abbreviation || '',
      headshot: a.athlete?.headshot?.href || '',
      starter: Boolean(a.starter),
      didNotPlay: Boolean(a.didNotPlay),
      reason: a.reason || '',
      min: get('MIN') || (a.didNotPlay ? 'DNP' : '0'),
      fg: get('FG') || '0-0',
      tp: get('3PT') || '0-0',
      ft: get('FT') || '0-0',
      oreb,
      dreb,
      reb,
      ast,
      stl,
      blk,
      to,
      pf,
      plusMinus: get('+/-') || '0',
      pts,
      tsPct,
      gmSc
    };
  });

  return {
    team: {
      id: teamBlock?.team?.id || '',
      abbr: teamBlock?.team?.abbreviation || '',
      name: teamBlock?.team?.displayName || '',
      logo: teamBlock?.team?.logo || ''
    },
    players
  };
}

function parseTeamStatsBlock(teamStatBlock) {
  const map = {};
  for (const s of teamStatBlock?.statistics || []) {
    map[s.name] = s.displayValue;
  }
  const [fgm, fga] = parseShootingSplit(map.fieldGoalsMade_fieldGoalsAttempted || '');
  const [tpm, tpa] = parseShootingSplit(map.threePointFieldGoalsMade_threePointFieldGoalsAttempted || '');
  const [ftm, fta] = parseShootingSplit(map.freeThrowsMade_freeThrowsAttempted || '');
  const tov = safeNum(map.totalTurnovers || map.turnovers, 0);
  const oreb = safeNum(map.offensiveRebounds, 0);
  const efgPct = fga > 0 ? Number((((fgm + 0.5 * tpm) / fga) * 100).toFixed(1)) : 0;
  const ftr = fga > 0 ? Number(((fta / fga) * 100).toFixed(1)) : 0;
  const possEst = fga + 0.44 * fta - oreb + tov;
  const tovPct = possEst > 0 ? Number(((tov / possEst) * 100).toFixed(1)) : 0;

  return {
    teamId: teamStatBlock?.team?.id || '',
    abbr: teamStatBlock?.team?.abbreviation || '',
    fg: map.fieldGoalsMade_fieldGoalsAttempted || '-',
    fgPct: map.fieldGoalPct || '-',
    tp: map.threePointFieldGoalsMade_threePointFieldGoalsAttempted || '-',
    tpPct: map.threePointFieldGoalPct || '-',
    ft: map.freeThrowsMade_freeThrowsAttempted || '-',
    ftPct: map.freeThrowPct || '-',
    rebounds: map.totalRebounds || '-',
    oreb: map.offensiveRebounds || '-',
    assists: map.assists || '-',
    steals: map.steals || '-',
    blocks: map.blocks || '-',
    turnovers: map.totalTurnovers || map.turnovers || '-',
    pointsInPaint: map.pointsInPaint || '-',
    fastBreakPoints: map.fastBreakPoints || '-',
    largestLead: map.largestLead || '-',
    fourFactors: {
      efgPct,
      tovPct,
      oreb,
      ftr,
      possEst: Math.round(possEst)
    }
  };
}

async function fetchGameSummary(eventId) {
  const data = await fetchJson(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=${encodeURIComponent(eventId)}`);
  const comp = data?.header?.competitions?.[0];
  const competitors = (comp?.competitors || []).map((c) => ({
    id: c.team?.id,
    abbr: c.team?.abbreviation,
    name: c.team?.displayName,
    logo: c.team?.logos?.[0]?.href || c.team?.logo || '',
    homeAway: c.homeAway,
    score: c.score ?? '',
    winner: Boolean(c.winner),
    record: c.record?.[0]?.displayValue || '',
    linescores: (c.linescores || []).map((l) => l.displayValue || l.value)
  }));

  const boxTeams = (data?.boxscore?.players || []).map(parseBoxScoreTeam);
  const teamStats = (data?.boxscore?.teams || []).map(parseTeamStatsBlock);

  const pickcenter = (data?.pickcenter || []).map((p) => ({
    provider: p.provider?.name || 'Sportsbook',
    details: p.details || '',
    overUnder: p.overUnder ?? null,
    spread: p.spread ?? null,
    homeMl: p.homeTeamOdds?.moneyLine ?? null,
    awayMl: p.awayTeamOdds?.moneyLine ?? null,
    homeFavorite: Boolean(p.homeTeamOdds?.favorite),
    awayFavorite: Boolean(p.awayTeamOdds?.favorite),
    homeWinPct: p.homeTeamOdds?.winPercentage ?? americanToImpliedProb(p.homeTeamOdds?.moneyLine),
    awayWinPct: p.awayTeamOdds?.winPercentage ?? americanToImpliedProb(p.awayTeamOdds?.moneyLine),
    openSpread: p.pointSpread?.home?.open?.line ?? p.homeTeamOdds?.open?.pointSpread?.alternateDisplayValue ?? null,
    openTotal: p.total?.over?.open?.line ?? p.open?.overUnder ?? null,
    openHomeMl: p.moneyline?.home?.open?.odds ?? p.homeTeamOdds?.open?.moneyLine?.american ?? null,
    openAwayMl: p.moneyline?.away?.open?.odds ?? p.awayTeamOdds?.open?.moneyLine?.american ?? null
  }));

  const injuries = (data?.injuries || []).map((teamInj) => ({
    teamId: teamInj.team?.id || '',
    teamName: teamInj.team?.displayName || '',
    teamAbbr: teamInj.team?.abbreviation || '',
    players: (teamInj.injuries || []).map((inj) => ({
      name: inj.athlete?.displayName || '',
      position: inj.athlete?.position?.abbreviation || '',
      status: inj.status || '',
      detail: inj.details?.detail || inj.shortComment || inj.longComment || '',
      returnDate: inj.details?.returnDate || ''
    }))
  }));

  const winProbability = (data?.winprobability || []).slice(-60).map((wp, idx) => ({
    idx,
    homeWinPct: Number((safeNum(wp.homeWinPercentage, 0.5) * 100).toFixed(1))
  }));

  const recentPlays = (data?.plays || []).slice(-12).reverse().map((pl) => ({
    clock: pl.clock?.displayValue || '',
    period: pl.period?.displayValue || '',
    text: pl.text || '',
    homeScore: pl.homeScore,
    awayScore: pl.awayScore,
    scoringPlay: Boolean(pl.scoringPlay)
  }));

  return {
    id: String(eventId),
    date: comp?.date || '',
    status: comp?.status?.type?.shortDetail || '',
    state: comp?.status?.type?.state || 'pre',
    venue: data?.gameInfo?.venue?.fullName || '',
    attendance: data?.gameInfo?.attendance || null,
    broadcasts: extractBroadcasts(comp),
    competitors,
    boxTeams,
    teamStats,
    pickcenter,
    injuries,
    winProbability,
    recentPlays,
    updatedAt: new Date().toISOString()
  };
}

async function fetchStandings(cfg = DEFAULT_NBA_CFG) {
  const c = { ...DEFAULT_NBA_CFG, ...cfg };
  const data = await fetchJson('https://site.api.espn.com/apis/v2/sports/basketball/nba/standings');
  const conferences = [];

  for (const child of data?.children || []) {
    const entries = (child?.standings?.entries || []).map((e) => {
      const sMap = {};
      for (const st of e.stats || []) {
        sMap[st.name] = st.displayValue ?? st.value;
        sMap[`num_${st.name}`] = st.value;
      }
      const isTarget = String(e.team?.id) === String(c.id) || e.team?.abbreviation === c.abbr;
      return {
        teamId: e.team?.id || '',
        abbr: e.team?.abbreviation || '',
        name: e.team?.displayName || '',
        shortName: e.team?.shortDisplayName || '',
        logo: e.team?.logos?.[0]?.href || '',
        isPistons: isTarget,
        isTeam: isTarget,
        seed: safeNum(sMap.num_playoffSeed, 99),
        wins: safeNum(sMap.num_wins, 0),
        losses: safeNum(sMap.num_losses, 0),
        winPct: sMap.winPercent || '.000',
        gb: sMap.gamesBehind || '-',
        home: sMap.Home || sMap['Home'] || '-',
        away: sMap.Road || sMap['Road'] || '-',
        l10: sMap['Last Ten Games'] || sMap.lastTen || '-',
        streak: sMap.streak || '-',
        ppg: sMap.avgPointsFor || '-',
        oppg: sMap.avgPointsAgainst || '-',
        diff: sMap.differential || sMap.pointDifferential || '0.0',
        diffNum: safeNum(sMap.num_differential ?? sMap.num_pointDifferential, 0)
      };
    }).sort((a, b) => a.seed - b.seed || b.wins - a.wins);

    conferences.push({
      name: child.name || '',
      abbreviation: child.abbreviation || '',
      teams: entries
    });
  }

  const east = conferences.find((x) => x.name.toLowerCase().includes('east')) || conferences[0] || { name: 'Eastern Conference', teams: [] };
  const west = conferences.find((x) => x.name.toLowerCase().includes('west')) || conferences[1] || { name: 'Western Conference', teams: [] };
  const primaryConf = c.conference === 'west' ? west : east;
  const teamStanding = primaryConf.teams.find((t) => t.isTeam) || east.teams.find((t) => t.isTeam) || west.teams.find((t) => t.isTeam) || null;

  return { east, west, pistonsStanding: teamStanding, teamStanding, updatedAt: new Date().toISOString() };
}

async function fetchAthleteSeasonStats(athleteId) {
  try {
    const data = await fetchJson(
      `https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba/athletes/${athleteId}/stats`,
      6500
    );
    const averagesCat = (data?.categories || []).find((c) => c.name === 'averages') || data?.categories?.[0];
    if (!averagesCat || !Array.isArray(averagesCat.statistics) || !averagesCat.statistics.length) return null;

    const names = averagesCat.names || [];
    // Take the most recent season row (last entry in statistics array)
    const latestRow = averagesCat.statistics[averagesCat.statistics.length - 1];
    const vals = latestRow?.stats || [];
    const map = {};
    names.forEach((n, idx) => { map[n] = vals[idx]; });
    return { season: latestRow?.season?.displayName || '', map };
  } catch {
    return null;
  }
}

async function fetchRosterAndStats(recentGameId = null, cfg = DEFAULT_NBA_CFG) {
  const c = { ...DEFAULT_NBA_CFG, ...cfg };
  const [rosterData, teamStatsData, allInjuriesData] = await Promise.all([
    fetchJson(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/${c.id}/roster`),
    fetchJson(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/${c.id}/statistics`).catch(() => null),
    fetchJson('https://site.api.espn.com/apis/site/v2/sports/basketball/nba/injuries').catch(() => null)
  ]);

  const athletes = rosterData?.athletes || [];

  // Fetch season averages for all rostered athletes in parallel batches of 6
  const statsResults = [];
  for (let i = 0; i < athletes.length; i += 6) {
    const chunk = athletes.slice(i, i + 6);
    const res = await Promise.all(chunk.map((a) => fetchAthleteSeasonStats(a.id)));
    statsResults.push(...res);
  }

  // Extract latest game starters if we have a recent game ID
  let recentStarterIds = new Set();
  if (recentGameId) {
    try {
      const summary = await fetchGameSummary(recentGameId);
      const detBox = summary.boxTeams.find((b) => String(b.team.id) === String(c.id) || b.team.abbr === c.abbr);
      for (const p of detBox?.players || []) {
        if (p.starter) recentStarterIds.add(String(p.id));
      }
    } catch {
      // ignore
    }
  }

  // Parse team-level injuries from league injuries endpoint
  const pistonsInjuries = [];
  const allTeamInjuries = {};
  for (const teamGroup of allInjuriesData?.injuries || []) {
    const tName = teamGroup.displayName || '';
    const tId = String(teamGroup.id || '');
    const list = (teamGroup.injuries || []).map((inj) => ({
      athleteId: String(inj.athlete?.id || ''),
      name: inj.athlete?.displayName || '',
      position: inj.athlete?.position?.abbreviation || '',
      headshot: inj.athlete?.headshot?.href || '',
      status: inj.status || '',
      detail: inj.details?.detail || inj.shortComment || '',
      type: inj.details?.type || '',
      returnDate: inj.details?.returnDate || '',
      date: inj.date || ''
    }));
    allTeamInjuries[tId] = { teamId: tId, teamName: tName, injuries: list };
    if (tId === String(c.id) || (c.keyword && tName.toLowerCase().includes(c.keyword))) {
      pistonsInjuries.push(...list);
    }
  }

  const injuryByAthlete = new Map();
  for (const inj of pistonsInjuries) {
    if (inj.athleteId) injuryByAthlete.set(inj.athleteId, inj);
    if (inj.name) injuryByAthlete.set(inj.name.toLowerCase(), inj);
  }

  const players = athletes.map((a, idx) => {
    const st = statsResults[idx]?.map || {};
    const gp = safeNum(st.gamesPlayed, 0);
    const gs = safeNum(st.gamesStarted, 0);
    const mpg = safeNum(st.avgMinutes, 0);
    const pts = safeNum(st.avgPoints, 0);
    const reb = safeNum(st.avgRebounds, 0);
    const oreb = safeNum(st.avgOffensiveRebounds, 0);
    const dreb = safeNum(st.avgDefensiveRebounds, 0);
    const ast = safeNum(st.avgAssists, 0);
    const stl = safeNum(st.avgSteals, 0);
    const blk = safeNum(st.avgBlocks, 0);
    const tov = safeNum(st.avgTurnovers, 0);
    const pf = safeNum(st.avgFouls, 0);
    const [fgm, fga] = parseShootingSplit(st['avgFieldGoalsMade-avgFieldGoalsAttempted'] || '');
    const [tpm, tpa] = parseShootingSplit(st['avgThreePointFieldGoalsMade-avgThreePointFieldGoalsAttempted'] || '');
    const [ftm, fta] = parseShootingSplit(st['avgFreeThrowsMade-avgFreeThrowsAttempted'] || '');
    const fgPct = safeNum(st.fieldGoalPct, fga > 0 ? (fgm / fga) * 100 : 0);
    const tpPct = safeNum(st.threePointFieldGoalPct, tpa > 0 ? (tpm / tpa) * 100 : 0);
    const ftPct = safeNum(st.freeThrowPct, fta > 0 ? (ftm / fta) * 100 : 0);

    // Advanced Metrics
    const tsa = fga + 0.44 * fta;
    const tsPct = tsa > 0 ? Number(((pts / (2 * tsa)) * 100).toFixed(1)) : 0;
    const efgPct = fga > 0 ? Number((((fgm + 0.5 * tpm) / fga) * 100).toFixed(1)) : 0;
    const astTo = tov > 0 ? Number((ast / tov).toFixed(2)) : (ast > 0 ? ast : 0);
    const gmSc = gp > 0 ? computeGameScore({ pts, fgm, fga, ftm, fta, oreb, dreb, stl, ast, blk, pf, to: tov }) : 0;
    const per36Factor = mpg >= 4 ? (36 / mpg) : 0;
    const pts36 = Number((pts * per36Factor).toFixed(1));
    const reb36 = Number((reb * per36Factor).toFixed(1));
    const ast36 = Number((ast * per36Factor).toFixed(1));
    const stocks36 = Number(((stl + blk) * per36Factor).toFixed(1));
    const tpAr = fga > 0 ? Number(((tpa / fga) * 100).toFixed(1)) : 0;
    const ftr = fga > 0 ? Number(((fta / fga) * 100).toFixed(1)) : 0;
    // Usage proxy: share of team possessions finished per minute (~100 team poss / 240 team min)
    const usgProxy = mpg >= 4 ? Number((((fga + 0.44 * fta + tov) / (mpg * 0.425)) * 20).toFixed(1)) : 0;

    const inj = injuryByAthlete.get(String(a.id)) || injuryByAthlete.get((a.displayName || '').toLowerCase()) || null;
    const isStarter = recentStarterIds.size > 0
      ? recentStarterIds.has(String(a.id))
      : (gp > 0 && gs / Math.max(gp, 1) >= 0.5);

    return {
      id: String(a.id),
      name: a.displayName || '',
      shortName: a.shortName || a.displayName || '',
      jersey: a.jersey || '',
      position: a.position?.abbreviation || '',
      height: a.displayHeight || '',
      weight: a.displayWeight || '',
      age: a.age || null,
      experience: a.experience?.years ?? 0,
      headshot: a.headshot?.href || '',
      injury: inj,
      isStarter,
      stats: {
        gp, gs,
        mpg: Number(mpg.toFixed(1)),
        pts: Number(pts.toFixed(1)),
        reb: Number(reb.toFixed(1)),
        ast: Number(ast.toFixed(1)),
        stl: Number(stl.toFixed(1)),
        blk: Number(blk.toFixed(1)),
        tov: Number(tov.toFixed(1)),
        fgPct: Number(fgPct.toFixed(1)),
        tpPct: Number(tpPct.toFixed(1)),
        ftPct: Number(ftPct.toFixed(1)),
        tpm: Number(tpm.toFixed(1)),
        tpa: Number(tpa.toFixed(1)),
        fga: Number(fga.toFixed(1)),
        fta: Number(fta.toFixed(1)),
        // Advanced
        tsPct,
        efgPct,
        astTo,
        gmSc,
        pts36,
        reb36,
        ast36,
        stocks36,
        tpAr,
        ftr,
        usgProxy
      }
    };
  }).sort((a, b) => b.stats.pts - a.stats.pts || b.stats.mpg - a.stats.mpg);

  // Build projected starting 5 (prioritize healthy starters, then highest-minute healthy players by role)
  const healthyStarters = players.filter((p) => p.isStarter && (!p.injury || p.injury.status.toLowerCase() !== 'out'));
  const projectedStarters = [...healthyStarters];
  if (projectedStarters.length < 5) {
    for (const p of players) {
      if (projectedStarters.length >= 5) break;
      if (projectedStarters.some((s) => s.id === p.id)) continue;
      if (p.injury && p.injury.status.toLowerCase() === 'out') continue;
      projectedStarters.push(p);
    }
  }

  // Parse team aggregate statistics
  const teamStatMap = {};
  for (const cat of teamStatsData?.results?.stats?.categories || []) {
    for (const s of cat.stats || []) {
      teamStatMap[s.name] = {
        value: s.value,
        displayValue: s.displayValue,
        rank: s.rankDisplayValue || ''
      };
    }
  }

  const teamFgm = safeNum(teamStatMap.avgFieldGoalsMade?.value, 0);
  const teamFga = safeNum(teamStatMap.avgFieldGoalsAttempted?.value, 0);
  const teamTpm = safeNum(teamStatMap.avgThreePointFieldGoalsMade?.value, 0);
  const teamFta = safeNum(teamStatMap.avgFreeThrowsAttempted?.value, 0);
  const teamOreb = safeNum(teamStatMap.avgOffensiveRebounds?.value, 0);
  const teamTov = safeNum(teamStatMap.avgTurnovers?.value, 0);
  const teamPts = safeNum(teamStatMap.avgPoints?.value, 0);
  const teamPoss = teamFga + 0.44 * teamFta - teamOreb + teamTov;

  const teamFourFactors = {
    ppg: teamStatMap.avgPoints?.displayValue || (teamPts ? teamPts.toFixed(1) : '-'),
    ppgRank: teamStatMap.avgPoints?.rank || '',
    fgPct: teamStatMap.fieldGoalPct?.displayValue || '-',
    tpPct: teamStatMap.threePointFieldGoalPct?.displayValue || '-',
    ftPct: teamStatMap.freeThrowPct?.displayValue || '-',
    reb: teamStatMap.avgRebounds?.displayValue || '-',
    ast: teamStatMap.avgAssists?.displayValue || '-',
    stl: teamStatMap.avgSteals?.displayValue || '-',
    blk: teamStatMap.avgBlocks?.displayValue || '-',
    tov: teamStatMap.avgTurnovers?.displayValue || '-',
    efgPct: teamFga > 0 ? Number((((teamFgm + 0.5 * teamTpm) / teamFga) * 100).toFixed(1)) : 0,
    tovPct: teamPoss > 0 ? Number(((teamTov / teamPoss) * 100).toFixed(1)) : 0,
    ftr: teamFga > 0 ? Number(((teamFta / teamFga) * 100).toFixed(1)) : 0,
    paceEst: teamPoss > 0 ? Number(teamPoss.toFixed(1)) : 0,
    offRtgEst: teamPoss > 0 ? Number(((teamPts / teamPoss) * 100).toFixed(1)) : 0
  };

  return {
    players,
    projectedStarters: projectedStarters.slice(0, 5),
    pistonsInjuries,
    allTeamInjuries,
    teamFourFactors,
    updatedAt: new Date().toISOString()
  };
}

module.exports = {
  PISTONS_ID,
  PISTONS_ABBR,
  americanToImpliedProb,
  fetchTeamInfo,
  fetchScoreboard,
  fetchSchedule,
  fetchGameSummary,
  fetchStandings,
  fetchRosterAndStats
};
