// Live ESPN NFL Data Engine (parameterized; defaults to Detroit Lions, Team ID: 8)
const LIONS_ID = '8';
const LIONS_ABBR = 'DET';
const DEFAULT_NFL_CFG = {
  id: LIONS_ID,
  abbr: LIONS_ABBR,
  name: 'Detroit Lions',
  shortName: 'Lions',
  logo: 'https://a.espncdn.com/i/teamlogos/nfl/500/det.png',
  radio: '97.1 The Ticket (WXYT-FM)',
  keyword: 'lions',
  conference: 'nfc'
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

function extractBroadcasts(comp) {
  const names = new Set();
  for (const b of comp?.broadcasts || []) {
    for (const n of b?.names || []) if (n) names.add(n);
    if (b?.media?.shortName) names.add(b.media.shortName);
  }
  for (const gb of comp?.geoBroadcasts || []) {
    if (gb?.media?.shortName) names.add(gb.media.shortName);
  }
  const list = Array.from(names);
  if (list.length === 0) list.push('FOX / CBS');
  return list;
}

function daysBetween(isoA, isoB) {
  return Math.round((new Date(isoB).getTime() - new Date(isoA).getTime()) / (24 * 3600 * 1000));
}

async function fetchLionsTeamInfo(cfg = DEFAULT_NFL_CFG) {
  const c = { ...DEFAULT_NFL_CFG, ...cfg };
  const data = await fetchJson(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/teams/${c.id}`);
  const t = data?.team || {};
  const records = {};
  for (const item of t?.record?.items || []) {
    records[item.type || item.description || 'total'] = item.summary;
    for (const s of item.stats || []) {
      records[`stat_${s.name}`] = s.value;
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
    avgPointsFor: safeNum(records.stat_avgPointsFor, 0),
    avgPointsAgainst: safeNum(records.stat_avgPointsAgainst, 0),
    differential: safeNum(records.stat_differential ?? records.stat_pointDifferential, 0),
    streak: safeNum(records.stat_streak, 0)
  };
}

async function fetchLionsScoreboard(cfg = DEFAULT_NFL_CFG) {
  const c = { ...DEFAULT_NFL_CFG, ...cfg };
  const data = await fetchJson('https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard');
  const events = data?.events || [];
  let teamGame = null;
  const leagueGames = [];

  for (const ev of events) {
    const comp = ev.competitions?.[0];
    if (!comp) continue;
    const home = comp.competitors?.find((x) => x.homeAway === 'home');
    const away = comp.competitors?.find((x) => x.homeAway === 'away');
    if (!home || !away) continue;

    const state = ev.status?.type?.state || 'pre';
    const oddsRaw = comp.odds?.[0] || null;
    const sit = comp.situation || null;

    const parsed = {
      id: ev.id,
      name: ev.name,
      shortName: ev.shortName,
      week: ev.week?.number || data?.week?.number || null,
      date: ev.date,
      state,
      completed: Boolean(ev.status?.type?.completed),
      statusDetail: ev.status?.type?.shortDetail || ev.status?.type?.detail || '',
      period: ev.status?.period || 0,
      clock: ev.status?.displayClock || '',
      venue: comp.venue?.fullName || '',
      broadcasts: extractBroadcasts(comp),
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
        spread: oddsRaw.spread ?? null
      } : null,
      situation: sit ? {
        downDistanceText: sit.shortDownDistanceText || sit.downDistanceText || '',
        possessionText: sit.possessionText || '',
        isRedZone: Boolean(sit.isRedZone),
        lastPlay: sit.lastPlay?.text || ''
      } : null
    };

    leagueGames.push(parsed);
    if (String(home.team?.id) === String(c.id) || String(away.team?.id) === String(c.id)) {
      teamGame = parsed;
    }
  }

  return {
    week: data?.week?.number || null,
    lionsGame: teamGame,
    teamGame,
    leagueGames,
    updatedAt: new Date().toISOString()
  };
}

async function fetchLionsSchedule(cfg = DEFAULT_NFL_CFG) {
  const c = { ...DEFAULT_NFL_CFG, ...cfg };
  const data = await fetchJson(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/teams/${c.id}/schedule`);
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
    const daysRest = i > 0 ? daysBetween(events[i - 1].date, ev.date) : null;
    const dObj = new Date(ev.date);
    const dow = dObj.getUTCDay(); // 4=Thu, 1=Mon
    const isShortWeek = daysRest !== null && daysRest <= 5;
    const isMiniBye = daysRest !== null && daysRest >= 10;
    const broadcasts = extractBroadcasts(comp);
    const isPrimetime = broadcasts.some((b) => /NBC|ESPN|PRIME|ABC|NFLN/i.test(b)) || dow === 5;

    games.push({
      id: ev.id,
      week: ev.week?.number || null,
      weekText: ev.week?.text || (ev.week?.number ? `Week ${ev.week.number}` : ''),
      date: ev.date,
      name: ev.name,
      shortName: ev.shortName,
      isHome: det.homeAway === 'home',
      state,
      completed,
      statusDetail: comp.status?.type?.shortDetail || '',
      venue: comp.venue?.fullName || '',
      broadcasts,
      radio: c.radio,
      daysRest,
      isShortWeek,
      isMiniBye,
      isPrimetime,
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
  const last5 = completedGames.slice(-5);
  const l5W = last5.filter((g) => g.won).length;

  return {
    season: data?.season?.displayName || '2026',
    totalGames: games.length,
    liveGame: liveGames[0] || null,
    nextGame: upcomingGames[0] || null,
    lastGame: completedGames[completedGames.length - 1] || null,
    recentGames: [...completedGames].reverse(),
    upcomingGames,
    last5: `${l5W}-${last5.length - l5W}`,
    updatedAt: new Date().toISOString()
  };
}

async function fetchLionsGameSummary(eventId) {
  const data = await fetchJson(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event=${encodeURIComponent(eventId)}`);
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

  // Parse NFL team totals
  const teamStats = (data?.boxscore?.teams || []).map((t) => {
    const map = {};
    for (const s of t.statistics || []) map[s.name] = s.displayValue;
    return {
      teamId: t.team?.id || '',
      abbr: t.team?.abbreviation || '',
      name: t.team?.displayName || '',
      totalYards: map.totalYards || '-',
      netPassingYards: map.netPassingYards || '-',
      rushingYards: map.rushingYards || '-',
      firstDowns: map.firstDowns || '-',
      thirdDownEff: map.thirdDownEff || '-',
      fourthDownEff: map.fourthDownEff || '-',
      redZoneAttempts: map.redZoneAttempts || '-',
      turnovers: map.turnovers || '0',
      possessionTime: map.possessionTime || '-',
      yardsPerPlay: map.yardsPerPlay || '-',
      penalties: map.totalPenaltiesYards || '-'
    };
  });

  // Parse NFL player box score categories (passing, rushing, receiving, defensive, kicking)
  const wantedCats = ['passing', 'rushing', 'receiving', 'defensive', 'kicking'];
  const boxTeams = (data?.boxscore?.players || []).map((t) => {
    const categories = (t.statistics || [])
      .filter((c) => wantedCats.includes(c.name))
      .map((c) => ({
        name: c.name,
        label: c.text || c.name,
        keys: c.labels || [],
        athletes: (c.athletes || []).slice(0, 10).map((a) => ({
          id: a.athlete?.id || '',
          name: a.athlete?.displayName || '',
          shortName: a.athlete?.shortName || a.athlete?.displayName || '',
          position: a.athlete?.position?.abbreviation || '',
          stats: a.stats || []
        }))
      }))
      .filter((c) => c.athletes.length > 0);
    return {
      team: {
        id: t.team?.id || '',
        abbr: t.team?.abbreviation || '',
        name: t.team?.displayName || '',
        logo: t.team?.logo || ''
      },
      categories
    };
  });

  const pickcenter = (data?.pickcenter || []).map((p) => ({
    provider: p.provider?.name || 'Sportsbook',
    details: p.details || '',
    overUnder: p.overUnder ?? null,
    spread: p.spread ?? null,
    homeMl: p.homeTeamOdds?.moneyLine ?? null,
    awayMl: p.awayTeamOdds?.moneyLine ?? null,
    homeWinPct: p.homeTeamOdds?.winPercentage ?? americanToImpliedProb(p.homeTeamOdds?.moneyLine),
    awayWinPct: p.awayTeamOdds?.winPercentage ?? americanToImpliedProb(p.awayTeamOdds?.moneyLine),
    openSpread: p.pointSpread?.home?.open?.line ?? null,
    openTotal: p.total?.over?.open?.line ?? p.open?.overUnder ?? null,
    openHomeMl: p.moneyline?.home?.open?.odds ?? null,
    openAwayMl: p.moneyline?.away?.open?.odds ?? null
  }));

  const scoringPlays = (data?.scoringPlays || []).map((sp) => ({
    period: `Q${sp.period?.number || ''}`,
    clock: sp.clock?.displayValue || '',
    teamAbbr: sp.team?.abbreviation || '',
    text: sp.text || '',
    homeScore: sp.homeScore,
    awayScore: sp.awayScore
  }));

  return {
    id: String(eventId),
    date: comp?.date || '',
    status: comp?.status?.type?.shortDetail || '',
    state: comp?.status?.type?.state || 'pre',
    venue: data?.gameInfo?.venue?.fullName || '',
    broadcasts: extractBroadcasts(comp),
    competitors,
    teamStats,
    boxTeams,
    pickcenter,
    scoringPlays,
    updatedAt: new Date().toISOString()
  };
}

async function fetchNflStandings(cfg = DEFAULT_NFL_CFG) {
  const c = { ...DEFAULT_NFL_CFG, ...cfg };
  const data = await fetchJson('https://site.api.espn.com/apis/v2/sports/football/nfl/standings');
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
        isLions: isTarget,
        isTeam: isTarget,
        seed: safeNum(sMap.num_playoffSeed, 99),
        wins: safeNum(sMap.num_wins, 0),
        losses: safeNum(sMap.num_losses, 0),
        ties: safeNum(sMap.num_ties, 0),
        winPct: sMap.winPercent || '.000',
        home: sMap.Home || '-',
        away: sMap.Road || '-',
        div: sMap['vs. Div.'] || sMap.divisionRecord || '-',
        conf: sMap['vs. Conf.'] || sMap.conferenceRecord || '-',
        streak: sMap.streak || '-',
        pf: sMap.pointsFor || '-',
        pa: sMap.pointsAgainst || '-',
        diff: sMap.differential || sMap.pointDifferential || '0',
        diffNum: safeNum(sMap.num_differential ?? sMap.num_pointDifferential, 0)
      };
    }).sort((a, b) => a.seed - b.seed || b.wins - a.wins);

    conferences.push({
      name: child.name || '',
      abbreviation: child.abbreviation || '',
      teams: entries
    });
  }

  const nfc = conferences.find((x) => x.abbreviation === 'NFC' || x.name.includes('National')) || conferences[0] || { name: 'NFC', teams: [] };
  const afc = conferences.find((x) => x.abbreviation === 'AFC' || x.name.includes('American')) || conferences[1] || { name: 'AFC', teams: [] };
  const primaryConf = c.conference === 'afc' ? afc : nfc;
  const teamStanding = primaryConf.teams.find((t) => t.isTeam) || nfc.teams.find((t) => t.isTeam) || afc.teams.find((t) => t.isTeam) || null;

  return { nfc, afc, lionsStanding: teamStanding, teamStanding, updatedAt: new Date().toISOString() };
}

function calcPasserRating(comp, att, yds, td, ints) {
  if (!att || att <= 0) return 0;
  const clamp = (v) => Math.max(0, Math.min(2.375, v));
  const a = clamp(((comp / att) - 0.3) * 5);
  const b = clamp(((yds / att) - 3) * 0.25);
  const c = clamp((td / att) * 20);
  const d = clamp(2.375 - ((ints / att) * 25));
  return Number((((a + b + c + d) / 6) * 100).toFixed(1));
}

async function fetchLionsRosterAndStats(cfg = DEFAULT_NFL_CFG) {
  const c = { ...DEFAULT_NFL_CFG, ...cfg };
  const [rosterData, statsData, allInjuriesData] = await Promise.all([
    fetchJson(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/teams/${c.id}/roster`),
    fetchJson(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/teams/${c.id}/statistics`).catch(() => null),
    fetchJson('https://site.api.espn.com/apis/site/v2/sports/football/nfl/injuries').catch(() => null)
  ]);

  // Flatten roster groups (offense, defense, specialTeam)
  const rosterById = new Map();
  const rosterList = [];
  for (const grp of rosterData?.athletes || []) {
    const unit = grp.position || 'roster';
    for (const a of grp.items || []) {
      const obj = {
        id: String(a.id),
        name: a.displayName || '',
        shortName: a.shortName || a.displayName || '',
        jersey: a.jersey || '',
        position: a.position?.abbreviation || '',
        unit,
        height: a.displayHeight || '',
        weight: a.displayWeight || '',
        age: a.age || null,
        experience: a.experience?.years ?? 0,
        headshot: a.headshot?.href || ''
      };
      rosterById.set(obj.id, obj);
      rosterList.push(obj);
    }
  }

  // Parse injuries across league
  const lionsInjuries = [];
  const allTeamInjuries = {};
  for (const teamGroup of allInjuriesData?.injuries || []) {
    const tId = String(teamGroup.id || '');
    const tName = teamGroup.displayName || '';
    const list = (teamGroup.injuries || []).map((inj) => ({
      athleteId: String(inj.athlete?.id || ''),
      name: inj.athlete?.displayName || '',
      position: inj.athlete?.position?.abbreviation || '',
      headshot: inj.athlete?.headshot?.href || '',
      status: inj.status || '',
      detail: inj.details?.detail || inj.shortComment || '',
      type: inj.details?.type || '',
      returnDate: inj.details?.returnDate || ''
    }));
    allTeamInjuries[tId] = { teamId: tId, teamName: tName, injuries: list };
    if (tId === String(c.id) || (c.keyword && tName.toLowerCase().includes(c.keyword))) {
      lionsInjuries.push(...list);
    }
  }

  // Extract team efficiency profile from team statistics
  const teamStatMap = {};
  for (const cat of statsData?.results?.stats?.categories || []) {
    for (const s of cat.stats || []) {
      teamStatMap[s.name] = { value: s.value, displayValue: s.displayValue, rank: s.rankDisplayValue || '' };
    }
  }

  const teamProfile = {
    ppg: teamStatMap.totalPointsPerGame?.displayValue || '-',
    ppgRank: teamStatMap.totalPointsPerGame?.rank || '',
    totalYpg: teamStatMap.yardsPerGame?.displayValue || teamStatMap.totalYardsPerGame?.displayValue || '-',
    passYpg: teamStatMap.netPassingYardsPerGame?.displayValue || teamStatMap.passingYardsPerGame?.displayValue || '-',
    rushYpg: teamStatMap.rushingYardsPerGame?.displayValue || '-',
    thirdDownPct: teamStatMap.thirdDownConvPct?.displayValue || '-',
    redZonePct: teamStatMap.redzoneScoringPct?.displayValue || '-',
    turnovers: teamStatMap.turnovers?.displayValue || '-',
    sacks: teamStatMap.sacks?.displayValue || '-'
  };

  // Pull season athlete leaders/stats via ESPN NFL team leaders endpoint + fallback per-athlete stats for top skill/defense players
  const keyPositions = new Set(['QB', 'RB', 'WR', 'TE', 'DE', 'DT', 'LB', 'CB', 'S', 'EDGE', 'K']);
  const skillCandidates = rosterList
    .filter((p) => keyPositions.has(p.position))
    .slice(0, 26);

  const passing = [];
  const rushing = [];
  const receiving = [];
  const defense = [];

  const fetchOneAthlete = async (player) => {
    try {
      const d = await fetchJson(
        `https://site.web.api.espn.com/apis/common/v3/sports/football/nfl/athletes/${player.id}/stats`,
        5500
      );
      for (const cat of d?.categories || []) {
        const names = cat.names || [];
        const latest = (cat.statistics || [])[cat.statistics.length - 1];
        if (!latest || !Array.isArray(latest.stats)) continue;
        // Only include current season (2026) rows if season year is present
        const yr = Number(latest.season?.year || 0);
        if (yr && yr < 2026) continue;
        const m = {};
        names.forEach((n, idx) => { m[n] = latest.stats[idx]; });
        const gp = safeNum(m.gamesPlayed, 0);

        if (cat.name === 'passing' && safeNum(m.passingAttempts, 0) >= 5) {
          const comp = safeNum(m.completions, 0);
          const att = safeNum(m.passingAttempts, 0);
          const yds = safeNum(m.passingYards, 0);
          const td = safeNum(m.passingTouchdowns, 0);
          const ints = safeNum(m.interceptions, 0);
          const sacks = safeNum(m.sacks, 0);
          const sackYds = safeNum(m.sackYardsLost, 0);
          const ypa = att > 0 ? Number((yds / att).toFixed(2)) : 0;
          const compPct = att > 0 ? Number(((comp / att) * 100).toFixed(1)) : 0;
          const anyA = (att + sacks) > 0
            ? Number(((yds + 20 * td - 45 * ints - sackYds) / (att + sacks)).toFixed(2))
            : 0;
          passing.push({
            ...player,
            gp,
            comp,
            att,
            compPct,
            yds,
            ypa,
            td,
            ints,
            sacks,
            rating: safeNum(m.QBRating, calcPasserRating(comp, att, yds, td, ints)),
            anyA
          });
        } else if (cat.name === 'rushing' && safeNum(m.rushingAttempts, 0) >= 5) {
          const att = safeNum(m.rushingAttempts, 0);
          const yds = safeNum(m.rushingYards, 0);
          const td = safeNum(m.rushingTouchdowns, 0);
          const lng = safeNum(m.longRushing, 0);
          const fum = safeNum(m.rushingFumbles, 0);
          rushing.push({
            ...player,
            gp,
            att,
            yds,
            ypc: att > 0 ? Number((yds / att).toFixed(2)) : 0,
            ypg: gp > 0 ? Number((yds / gp).toFixed(1)) : 0,
            td,
            lng,
            fum
          });
        } else if (cat.name === 'receiving' && safeNum(m.receptions, 0) >= 3) {
          const rec = safeNum(m.receptions, 0);
          const tgts = safeNum(m.receivingTargets, rec);
          const yds = safeNum(m.receivingYards, 0);
          const td = safeNum(m.receivingTouchdowns, 0);
          const lng = safeNum(m.longReception, 0);
          receiving.push({
            ...player,
            gp,
            rec,
            tgts,
            catchPct: tgts > 0 ? Number(((rec / tgts) * 100).toFixed(1)) : 0,
            yds,
            ypr: rec > 0 ? Number((yds / rec).toFixed(1)) : 0,
            ypt: tgts > 0 ? Number((yds / tgts).toFixed(2)) : 0,
            ypg: gp > 0 ? Number((yds / gp).toFixed(1)) : 0,
            td,
            lng,
            pprPg: gp > 0 ? Number(((rec + yds * 0.1 + td * 6) / gp).toFixed(1)) : 0
          });
        } else if (cat.name === 'defensive' && (safeNum(m.totalTackles, 0) >= 5 || safeNum(m.sacks, 0) > 0 || safeNum(m.interceptions, 0) > 0)) {
          const tackles = safeNum(m.totalTackles, 0);
          const solo = safeNum(m.soloTackles, 0);
          const sacks = safeNum(m.sacks, 0);
          const tfl = safeNum(m.tacklesForLoss, 0);
          const pd = safeNum(m.passesDefended, 0);
          const ints = safeNum(m.interceptions, 0);
          const ff = safeNum(m.forcedFumbles, 0);
          defense.push({
            ...player,
            gp,
            tackles,
            solo,
            sacks,
            tfl,
            pd,
            ints,
            ff,
            impactPlays: Number((sacks + tfl + ints * 2 + ff * 2).toFixed(1))
          });
        }
      }
    } catch {
      // ignore individual timeout
    }
  };

  for (let i = 0; i < skillCandidates.length; i += 7) {
    await Promise.all(skillCandidates.slice(i, i + 7).map(fetchOneAthlete));
  }

  passing.sort((a, b) => b.yds - a.yds);
  rushing.sort((a, b) => b.yds - a.yds);
  receiving.sort((a, b) => b.yds - a.yds);
  defense.sort((a, b) => b.tackles - a.tackles || b.sacks - a.sacks);

  // Build Featured Core Starters Strip (QB1, RB1, WR1, WR2, TE1, EDGE1, LB1, DB1)
  const injByName = new Map(lionsInjuries.map((i) => [i.name.toLowerCase(), i]));
  const pickStar = (arr) => arr[0] ? { ...arr[0], injury: injByName.get(arr[0].name.toLowerCase()) || null } : null;
  const featuredStars = [
    pickStar(passing),
    pickStar(rushing),
    receiving[0] ? { ...receiving[0], injury: injByName.get(receiving[0].name.toLowerCase()) || null } : null,
    receiving[1] ? { ...receiving[1], injury: injByName.get(receiving[1].name.toLowerCase()) || null } : null,
    defense.sort((a, b) => b.sacks - a.sacks)[0] ? { ...defense.sort((a, b) => b.sacks - a.sacks)[0], injury: injByName.get(defense[0].name.toLowerCase()) || null } : null
  ].filter(Boolean);

  // Re-sort defense back by tackles for table
  defense.sort((a, b) => b.tackles - a.tackles || b.sacks - a.sacks);

  return {
    rosterCount: rosterList.length,
    featuredStars,
    stats: { passing, rushing, receiving, defense },
    lionsInjuries,
    allTeamInjuries,
    teamProfile,
    updatedAt: new Date().toISOString()
  };
}

module.exports = {
  LIONS_ID,
  LIONS_ABBR,
  americanToImpliedProb,
  fetchLionsTeamInfo,
  fetchLionsScoreboard,
  fetchLionsSchedule,
  fetchLionsGameSummary,
  fetchNflStandings,
  fetchLionsRosterAndStats
};
