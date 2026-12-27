// Multi-Team Hub Aggregator for Manchester United, India Men's Cricket & Sunrisers Hyderabad
// Combines with Pistons & Lions data to power the Top-Level All-Teams Command Center

const { XMLParser } = require('fast-xml-parser');
const { fetchIndiaSchedule, fetchSrhSchedule } = require('./cricket');

const UA = 'Mozilla/5.0 (compatible; MyTeamsHub/1.0)';
const xmlParser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_', textNodeName: '#text', trimValues: true, processEntities: { enabled: true, maxTotalExpansions: 50000, maxEntityCount: 50000 } });

function asArray(v) { return !v ? [] : (Array.isArray(v) ? v : [v]); }
function textVal(n) {
  if (n === null || n === undefined) return '';
  if (typeof n === 'string' || typeof n === 'number') return String(n);
  if (typeof n === 'object') return String(n['#text'] || n['@_href'] || '');
  return '';
}
function stripHtml(html) {
  return String(html || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, ' ').trim();
}
function parseDateSafe(d) {
  const p = new Date(d || 0);
  return Number.isNaN(p.getTime()) ? new Date(0).toISOString() : p.toISOString();
}

async function fetchJson(url, timeoutMs = 8000) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function fetchRss(url, defaultSource, teamKey, teamLabel) {
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) return [];
    const doc = xmlParser.parse(await res.text());
    const items = asArray(doc?.rss?.channel?.item);
    return items.slice(0, 14).map((it) => {
      let title = stripHtml(textVal(it.title));
      const dash = title.lastIndexOf(' - ');
      if (dash > 24 && title.length - dash < 42) title = title.slice(0, dash).trim();
      return {
        title,
        link: textVal(it.link),
        pubDate: parseDateSafe(it.pubDate),
        source: stripHtml(textVal(it.source)) || defaultSource,
        description: stripHtml(textVal(it.description)).slice(0, 180),
        teamKey,
        teamLabel
      };
    }).filter((x) => x.title && x.link);
  } catch {
    return [];
  }
}

// ---------- 1. MANCHESTER UNITED (LIVE ESPN PREMIER LEAGUE + NEWS) ----------
async function fetchManUtdSummary() {
  const MAN_UTD_ID = '360';
  const [teamData, schedPast, schedFuture, standData, espnNews, googleNews] = await Promise.all([
    fetchJson(`https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/teams/${MAN_UTD_ID}`).catch(() => null),
    fetchJson(`https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/teams/${MAN_UTD_ID}/schedule`).catch(() => null),
    fetchJson(`https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/teams/${MAN_UTD_ID}/schedule?fixture=true`).catch(() => null),
    fetchJson('https://site.api.espn.com/apis/v2/sports/soccer/eng.1/standings').catch(() => null),
    fetchJson(`https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/news?team=${MAN_UTD_ID}&limit=10`).catch(() => null),
    fetchRss(
      'https://news.google.com/rss/search?q=%22Manchester+United%22+Premier+League+when:7d&hl=en-US&gl=US&ceid=US:en',
      'Football Wire',
      'manutd',
      'Man Utd'
    )
  ]);

  const t = teamData?.team || {};
  const logo = t.logos?.[0]?.href || 'https://a.espncdn.com/i/teamlogos/soccer/500/360.png';

  // Parse EPL Standing for Man Utd
  let tableEntry = null;
  const eplEntries = standData?.children?.[0]?.standings?.entries || [];
  for (const e of eplEntries) {
    if (String(e.team?.id) === MAN_UTD_ID || (e.team?.abbreviation || '').toUpperCase() === 'MUN') {
      const m = {};
      for (const s of e.stats || []) m[s.name] = s.displayValue ?? s.value;
      tableEntry = {
        rank: m.rank || '',
        points: m.points || '',
        played: m.gamesPlayed || '',
        record: `${m.wins || 0}-${m.ties || 0}-${m.losses || 0}`,
        gd: m.pointDifferential || ''
      };
      break;
    }
  }

  // Merge completed results + upcoming fixtures
  const byId = new Map();
  for (const ev of [...(schedPast?.events || []), ...(schedFuture?.events || [])]) {
    if (byId.has(ev.id)) continue;
    const comp = ev.competitions?.[0];
    if (!comp) continue;
    const utd = comp.competitors?.find((c) => String(c.team?.id) === MAN_UTD_ID);
    const opp = comp.competitors?.find((c) => c !== utd);
    if (!utd || !opp) continue;
    const state = comp.status?.type?.state || ev.status?.type?.state || 'pre';
    const completed = Boolean(comp.status?.type?.completed || ev.status?.type?.completed);
    const utdScore = typeof utd.score === 'object' ? utd.score?.displayValue : utd.score;
    const oppScore = typeof opp.score === 'object' ? opp.score?.displayValue : opp.score;
    byId.set(ev.id, {
      id: ev.id,
      date: ev.date,
      competition: ev.league?.shortName || ev.season?.displayName || 'Premier League',
      isHome: utd.homeAway === 'home',
      state,
      completed,
      statusDetail: comp.status?.type?.shortDetail || '',
      venue: comp.venue?.fullName || (utd.homeAway === 'home' ? 'Old Trafford' : ''),
      broadcasts: [
        ...(comp.broadcasts || []).flatMap((b) => b.names || []),
        ...(comp.geoBroadcasts || []).map((b) => b.media?.shortName || b.media?.name)
      ].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).slice(0, 2),
      opponent: {
        name: opp.team?.displayName || opp.team?.shortDisplayName || '',
        shortName: opp.team?.shortDisplayName || opp.team?.abbreviation || '',
        abbr: opp.team?.abbreviation || '',
        logo: opp.team?.logos?.[0]?.href || opp.team?.logo || ''
      },
      scoreText: completed || state === 'in' ? `${utdScore ?? 0}–${oppScore ?? 0}` : '',
      won: completed ? Boolean(utd.winner) : null
    });
  }

  const fixtures = Array.from(byId.values()).sort((a, b) => new Date(a.date) - new Date(b.date));
  const liveMatch = fixtures.find((f) => f.state === 'in') || null;
  const upcoming = fixtures.filter((f) => !f.completed && f.state !== 'in').slice(0, 6);
  const recent = fixtures.filter((f) => f.completed).slice(-5).reverse();

  const isUnitedHeadline = (title) => {
    if (!title || /[\u3000-\u9FFF\uAC00-\uD7AF\u0600-\u06FF\u0400-\u04FF]/.test(title)) return false;
    return /man(?:chester)?\s*utd|manchester united|old trafford|pochettino|carrick|red devils|bruno fernandes|mainoo|amad|sesko|cunha|mbeumo|de ligt|yoro|mufc/i.test(title);
  };

  const espnArticles = (espnNews?.articles || []).map((a) => ({
    title: a.headline || '',
    link: a.links?.web?.href || '',
    pubDate: parseDateSafe(a.published),
    source: 'ESPN FC',
    description: a.description || '',
    teamKey: 'manutd',
    teamLabel: 'Man Utd'
  }));

  const news = dedupeNews([...espnArticles, ...googleNews]).filter((a) => isUnitedHeadline(a.title)).slice(0, 12);

  return {
    key: 'manutd',
    name: 'Manchester United',
    shortName: 'Man Utd',
    sport: 'Premier League',
    logo,
    accent: '#DA291C',
    record: tableEntry ? `${tableEntry.record} (${tableEntry.points} pts)` : (t.record?.items?.[0]?.summary || 'Premier League'),
    standingBadge: tableEntry?.rank ? `#${tableEntry.rank} EPL · GD ${tableEntry.gd}` : (t.standingSummary || 'Premier League'),
    liveMatch,
    nextMatch: upcoming[0] || null,
    lastMatch: recent[0] || null,
    upcoming,
    recent,
    news,
    updatedAt: new Date().toISOString()
  };
}

// ---------- 2. INDIA MEN'S CRICKET (LIVE NEWS + 2026-27 INTERNATIONAL SCHEDULE) ----------
const INDIA_CRICKET_FIXTURES_2026_27 = [
  { id: 'ind_sl_t20_1', date: '2026-12-22T13:30:00Z', format: 'T20I', series: 'SL Tour of India', matchLabel: '1st T20I vs Sri Lanka', opponent: 'Sri Lanka', venue: 'Rajkot', broadcast: 'JioHotstar / Willow TV', result: 'IND won · 1-0 lead' },
  { id: 'ind_sl_t20_2', date: '2026-12-24T13:30:00Z', format: 'T20I', series: 'SL Tour of India', matchLabel: '2nd T20I vs Sri Lanka', opponent: 'Sri Lanka', venue: 'Cuttack', broadcast: 'JioHotstar / Willow TV' },
  { id: 'ind_sl_t20_3', date: '2026-12-27T13:30:00Z', format: 'T20I', series: 'SL Tour of India', matchLabel: '3rd T20I vs Sri Lanka', opponent: 'Sri Lanka', venue: 'Pune', broadcast: 'JioHotstar / Willow TV' },
  { id: 'ind_zim_odi_1', date: '2027-01-03T08:00:00Z', format: 'ODI', series: 'ZIM Tour of India', matchLabel: '1st ODI vs Zimbabwe', opponent: 'Zimbabwe', venue: 'Eden Gardens, Kolkata', broadcast: 'JioHotstar / Willow TV' },
  { id: 'ind_zim_odi_2', date: '2027-01-06T08:00:00Z', format: 'ODI', series: 'ZIM Tour of India', matchLabel: '2nd ODI vs Zimbabwe', opponent: 'Zimbabwe', venue: 'Hyderabad', broadcast: 'JioHotstar / Willow TV' },
  { id: 'ind_zim_odi_3', date: '2027-01-09T08:00:00Z', format: 'ODI', series: 'ZIM Tour of India', matchLabel: '3rd ODI vs Zimbabwe', opponent: 'Zimbabwe', venue: 'Wankhede, Mumbai', broadcast: 'JioHotstar / Willow TV' },
  { id: 'ind_aus_test_1', date: '2027-01-21T04:00:00Z', format: 'TEST', series: 'Border-Gavaskar Trophy', matchLabel: '1st Test vs Australia', opponent: 'Australia', venue: 'Nagpur', broadcast: 'JioHotstar / Willow TV' },
  { id: 'ind_aus_test_2', date: '2027-01-29T04:00:00Z', format: 'TEST', series: 'Border-Gavaskar Trophy', matchLabel: '2nd Test vs Australia', opponent: 'Australia', venue: 'Chepauk, Chennai', broadcast: 'JioHotstar / Willow TV' }
];

async function fetchIndiaCricketSummary() {
  const [sched, cricinfoRss, googleIndia] = await Promise.all([
    fetchIndiaSchedule().catch(() => null),
    fetchRss('https://www.espncricinfo.com/rss/content/story/feeds/6.xml', 'ESPNcricinfo', 'india', 'India Cricket'),
    fetchRss(
      'https://news.google.com/rss/search?q=%22India+cricket%22+OR+%22Team+India%22+(T20I+OR+ODI+OR+Test+OR+BCCI+OR+Sri+Lanka+OR+Australia)+when:7d&hl=en-US&gl=US&ceid=US:en',
      'Cricket Wire',
      'india',
      'India Cricket'
    )
  ]);

  const liveMatch = sched?.liveMatches?.[0] || null;
  const upcoming = sched?.upcomingGames || [];
  const recent = sched?.recentGames || [];
  const next = upcoming[0] || null;
  const last = recent[0] || null;

  return {
    key: 'india',
    name: "India Men's Cricket",
    shortName: 'India Cricket',
    sport: 'International Cricket',
    logo: 'https://a.espncdn.com/i/teamlogos/cricket/500/6.png',
    accent: '#0072CE',
    record: 'Home Season 2026–27',
    standingBadge: 'T20I #1 · ODI #1 · Test #2',
    liveMatch: liveMatch ? {
      ...liveMatch,
      competition: `${liveMatch.format} · ${liveMatch.series}`,
      scoreText: liveMatch.scoreLine || liveMatch.status || 'LIVE',
      statusDetail: liveMatch.status || 'LIVE'
    } : null,
    nextMatch: next ? {
      id: next.matchId || next.id,
      matchId: next.matchId || null,
      date: next.date,
      competition: `${next.format} · ${next.series}`,
      matchLabel: next.matchLabel,
      isHome: true,
      venue: next.venue,
      broadcast: next.broadcast,
      opponent: { name: next.opponent, shortName: next.opponentShort || next.opponent }
    } : null,
    lastMatch: last ? {
      id: last.matchId || last.id,
      matchId: last.matchId || null,
      date: last.date,
      competition: `${last.format} · ${last.series}`,
      matchLabel: last.matchLabel,
      opponent: { name: last.opponent, shortName: last.opponentShort || last.opponent },
      scoreText: last.scoreLine || last.result || 'Completed',
      status: last.status || last.result || '',
      outcome: last.outcome || (last.won === true ? 'W' : last.won === false ? 'L' : 'FT')
    } : null,
    upcoming: upcoming.slice(0, 6),
    recent: recent.slice(0, 5),
    news: dedupeNews([...cricinfoRss, ...googleIndia]).slice(0, 12),
    updatedAt: new Date().toISOString()
  };
}

// ---------- 3. SUNRISERS HYDERABAD (IPL 2027 SQUAD + LIVE MATCHES & NEWS) ----------
const SRH_SQUAD_IPL_2027 = {
  season: 'IPL 2027',
  lastSeasonFinish: '3rd Place (9–5, Eliminator in IPL 2026)',
  captain: 'Pat Cummins',
  purseLeft: '₹10.60 Cr',
  coreStars: [
    { name: 'Heinrich Klaasen', role: 'WK-Batter (OS)', price: '₹23.0 Cr', tag: 'Retained' },
    { name: 'Pat Cummins (c)', role: 'Pace Bowler (OS)', price: '₹18.0 Cr', tag: 'Retained' },
    { name: 'Bailapudi Yeswanth', role: 'Leg-Spinner', price: '₹15.25 Cr', tag: 'Auction Marquee' },
    { name: 'Abhishek Sharma', role: 'Opener / All-Rounder', price: '₹14.0 Cr', tag: 'Retained' },
    { name: 'Ishan Kishan', role: 'WK-Batter', price: '₹11.25 Cr', tag: 'Retained' },
    { name: 'Nitish Kumar Reddy', role: 'Pace All-Rounder', price: '₹6.0 Cr', tag: 'Retained' },
    { name: 'T. Natarajan', role: 'Left-Arm Pace', price: '₹5.0 Cr', tag: 'Trade In' },
    { name: 'Khaleel Ahmed', role: 'Left-Arm Pace', price: '₹4.8 Cr', tag: 'Trade In' },
    { name: 'Shai Hope', role: 'Top-Order WK (OS)', price: '₹3.8 Cr', tag: 'Auction Buy' },
    { name: 'Rachin Ravindra', role: 'All-Rounder (OS)', price: '₹2.0 Cr', tag: 'Auction Buy' },
    { name: 'Shimron Hetmyer', role: 'Finisher (OS)', price: '₹2.0 Cr', tag: 'Auction Buy' },
    { name: 'Nathan Ellis', role: 'Death Bowler (OS)', price: '₹2.0 Cr', tag: 'Trade In' }
  ],
  nextMilestone: {
    id: 'srh_ipl_2027_start',
    date: '2027-03-22T14:00:00Z',
    competition: 'TATA IPL 2027',
    matchLabel: 'IPL 2027 Season Opener Window',
    venue: 'Rajiv Gandhi Intl Stadium, Hyderabad',
    broadcast: 'JioHotstar / Willow TV',
    opponent: { name: 'IPL 2027 Schedule TBA', shortName: 'IPL 2027' }
  }
};

async function fetchSrhSummary() {
  const [sched, googleSrh, iplNews] = await Promise.all([
    fetchSrhSchedule().catch(() => null),
    fetchRss(
      'https://news.google.com/rss/search?q=%22Sunrisers+Hyderabad%22+OR+%22SRH%22+IPL+when:14d&hl=en-US&gl=US&ceid=US:en',
      'IPL Wire',
      'srh',
      'Sunrisers'
    ),
    fetchRss(
      'https://news.google.com/rss/search?q=%22IPL+2027%22+(Sunrisers+OR+Hyderabad+OR+Cummins+OR+Klaasen+OR+Abhishek+Sharma)+when:14d&hl=en-US&gl=US&ceid=US:en',
      'Cricket Wire',
      'srh',
      'Sunrisers'
    )
  ]);

  const liveMatch = sched?.liveMatches?.[0] || null;
  const upcoming = sched?.upcomingGames || [];
  const recent = sched?.recentGames || [];
  const next = upcoming[0] || null;
  const last = recent[0] || null;

  return {
    key: 'srh',
    name: 'Sunrisers Hyderabad',
    shortName: 'Sunrisers',
    sport: 'TATA IPL',
    logo: '/srh-logo.svg',
    accent: '#F26522',
    record: 'IPL 2026: 3rd (9–5)',
    standingBadge: '25-Man IPL 2027 Squad Locked',
    liveMatch: liveMatch ? {
      ...liveMatch,
      competition: `${liveMatch.format} · ${liveMatch.series}`,
      scoreText: liveMatch.scoreLine || liveMatch.status || 'LIVE',
      statusDetail: liveMatch.status || 'LIVE'
    } : null,
    nextMatch: next ? {
      id: next.matchId || next.id,
      matchId: next.matchId || null,
      date: next.date,
      competition: next.series || 'TATA IPL',
      matchLabel: next.matchLabel,
      venue: next.venue,
      broadcast: next.broadcast,
      opponent: { name: next.opponent, shortName: next.opponentShort || next.opponent }
    } : SRH_SQUAD_IPL_2027.nextMilestone,
    lastMatch: last ? {
      id: last.matchId || last.id,
      matchId: last.matchId || null,
      date: last.date,
      competition: last.series || 'IPL 2026',
      matchLabel: last.matchLabel,
      scoreText: last.scoreLine || last.status || 'Completed',
      status: last.status || '',
      outcome: last.outcome || (last.won === true ? 'W' : last.won === false ? 'L' : 'FT')
    } : {
      competition: 'IPL 2026 Eliminator',
      matchLabel: 'vs Rajasthan Royals',
      scoreText: '196 all out (Eliminator)'
    },
    upcoming: upcoming.slice(0, 6),
    recent: recent.slice(0, 5),
    squad: SRH_SQUAD_IPL_2027,
    news: dedupeNews([...googleSrh, ...iplNews]).slice(0, 12),
    updatedAt: new Date().toISOString()
  };
}

function dedupeNews(items) {
  const seen = new Set();
  const out = [];
  for (const it of items) {
    const k = (it.title || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 48);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(it);
  }
  return out.sort((a, b) => new Date(b.pubDate) - new Date(a.pubDate));
}

function buildUnifiedHub({ pistons, warriors, lions, niners, manutd, india, srh }) {
  // Build unified chronological upcoming & live match calendar across all 7 teams
  const calendar = [];

  const pushNbaGame = (teamKey, teamName, g, isLive = false) => {
    if (!g) return;
    const bc = (g.broadcasts || []).join(' / ');
    calendar.push({
      teamKey,
      teamName,
      sport: 'NBA',
      competition: 'NBA',
      broadcast: bc,
      date: g.date,
      isLive,
      title: isLive
        ? `${g.away.abbr} ${g.away.score} — ${g.home.abbr} ${g.home.score}`
        : `${teamName} ${g.isHome ? 'vs' : '@'} ${g.opponent?.name || ''}`,
      sub: isLive ? g.statusDetail : (g.venue || 'NBA'),
      badge: isLive ? 'LIVE' : (g.isB2B ? 'B2B' : 'NBA'),
      gameId: g.id,
      actionType: teamKey
    });
  };

  if (pistons?.scoreboard?.pistonsGame?.state === 'in') {
    pushNbaGame('pistons', 'Detroit Pistons', pistons.scoreboard.pistonsGame, true);
  }
  for (const g of (pistons?.schedule?.upcomingGames || []).slice(0, 4)) {
    pushNbaGame('pistons', 'Detroit Pistons', g, false);
  }

  if (warriors?.scoreboard?.teamGame?.state === 'in') {
    pushNbaGame('warriors', 'Golden State Warriors', warriors.scoreboard.teamGame, true);
  }
  for (const g of (warriors?.schedule?.upcomingGames || []).slice(0, 4)) {
    pushNbaGame('warriors', 'Golden State Warriors', g, false);
  }

  const pushNflGame = (teamKey, teamName, g, isLive = false) => {
    if (!g) return;
    const bc = (g.broadcasts || []).join(' / ');
    calendar.push({
      teamKey,
      teamName,
      sport: 'NFL',
      competition: 'NFL',
      broadcast: bc,
      date: g.date,
      isLive,
      title: isLive
        ? `${g.away.abbr} ${g.away.score} — ${g.home.abbr} ${g.home.score}`
        : `${teamName} ${g.isHome ? 'vs' : '@'} ${g.opponent?.name || ''}`,
      sub: isLive ? `${g.statusDetail} · ${g.situation?.downDistanceText || ''}` : (g.weekText || 'NFL'),
      badge: isLive ? 'LIVE' : (g.isPrimetime ? 'PRIMETIME' : 'NFL'),
      gameId: g.id,
      actionType: teamKey
    });
  };

  if (lions?.scoreboard?.lionsGame?.state === 'in') {
    pushNflGame('lions', 'Detroit Lions', lions.scoreboard.lionsGame, true);
  }
  for (const g of (lions?.schedule?.upcomingGames || []).slice(0, 3)) {
    pushNflGame('lions', 'Detroit Lions', g, false);
  }

  if (niners?.scoreboard?.teamGame?.state === 'in') {
    pushNflGame('niners', 'San Francisco 49ers', niners.scoreboard.teamGame, true);
  }
  for (const g of (niners?.schedule?.upcomingGames || []).slice(0, 3)) {
    pushNflGame('niners', 'San Francisco 49ers', g, false);
  }

  if (manutd?.liveMatch) {
    calendar.push({
      teamKey: 'manutd',
      teamName: 'Manchester United',
      sport: 'EPL',
      competition: manutd.liveMatch.competition || 'Premier League',
      broadcast: (manutd.liveMatch.broadcasts || []).join(' / '),
      date: manutd.liveMatch.date,
      isLive: true,
      title: `Man Utd ${manutd.liveMatch.scoreText} ${manutd.liveMatch.opponent.shortName}`,
      sub: `${manutd.liveMatch.competition} · ${manutd.liveMatch.statusDetail}`,
      badge: 'LIVE',
      actionType: 'manutd'
    });
  }
  for (const f of (manutd?.upcoming || []).slice(0, 4)) {
    calendar.push({
      teamKey: 'manutd',
      teamName: 'Manchester United',
      sport: 'EPL',
      competition: f.competition || 'Premier League',
      broadcast: (f.broadcasts || []).join(' / '),
      date: f.date,
      isLive: false,
      title: `Man Utd ${f.isHome ? 'vs' : '@'} ${f.opponent.name}`,
      sub: `${f.competition} · ${f.venue || ''}`,
      badge: 'EPL',
      actionType: 'manutd'
    });
  }

  if (india?.liveMatch) {
    const c = india.liveMatch;
    calendar.push({
      teamKey: 'india',
      teamName: "India Men's Cricket",
      sport: c.format || 'Cricket',
      competition: c.series || 'India Cricket',
      broadcast: c.broadcast || 'Willow TV',
      date: c.date,
      isLive: true,
      title: c.matchLabel,
      sub: c.scoreLine ? `${c.scoreLine} · ${c.status || 'Live'}` : (c.status || c.series || 'Live'),
      badge: 'LIVE',
      gameId: c.matchId || null,
      boxSport: c.matchId ? 'cricket' : null,
      actionType: 'india'
    });
  }
  for (const c of (india?.upcoming || []).slice(0, 4)) {
    calendar.push({
      teamKey: 'india',
      teamName: "India Men's Cricket",
      sport: c.format,
      competition: c.series || 'India Cricket',
      broadcast: c.broadcast || 'Willow TV',
      date: c.date,
      isLive: false,
      title: c.matchLabel,
      sub: `${c.series} · ${c.venue}`,
      badge: c.format,
      gameId: c.matchId || null,
      boxSport: null,
      actionType: 'india'
    });
  }

  if (srh?.liveMatch) {
    const c = srh.liveMatch;
    calendar.push({
      teamKey: 'srh',
      teamName: 'Sunrisers Hyderabad',
      sport: 'IPL',
      competition: c.series || 'IPL',
      broadcast: c.broadcast || 'Willow TV',
      date: c.date,
      isLive: true,
      title: c.matchLabel,
      sub: c.scoreLine ? `${c.scoreLine} · ${c.status || 'Live'}` : (c.status || 'IPL Live'),
      badge: 'LIVE',
      gameId: c.matchId || null,
      boxSport: c.matchId ? 'cricket' : null,
      actionType: 'srh'
    });
  }
  if (srh?.nextMatch) {
    calendar.push({
      teamKey: 'srh',
      teamName: 'Sunrisers Hyderabad',
      sport: 'IPL',
      competition: srh.nextMatch.competition || 'TATA IPL',
      broadcast: 'Willow TV',
      date: srh.nextMatch.date,
      isLive: false,
      title: srh.nextMatch.matchLabel,
      sub: `${srh.nextMatch.competition} · ${srh.nextMatch.venue}`,
      badge: 'IPL 2027',
      actionType: 'srh'
    });
  }

  calendar.sort((a, b) => {
    if (a.isLive && !b.isLive) return -1;
    if (!a.isLive && b.isLive) return 1;
    return new Date(a.date) - new Date(b.date);
  });

  // Build unified live + recently completed matches across all 7 teams
  const recentResults = [];
  const pushRecentNba = (teamKey, teamName, data) => {
    const liveG = data?.scoreboard?.teamGame || data?.scoreboard?.pistonsGame;
    if (liveG?.state === 'in') {
      recentResults.push({
        teamKey,
        teamName,
        sport: 'NBA',
        date: liveG.date,
        isLive: true,
        outcome: 'LIVE',
        title: `${liveG.away.abbr} ${liveG.away.score} — ${liveG.home.abbr} ${liveG.home.score}`,
        scoreText: `${liveG.away.score}–${liveG.home.score}`,
        sub: liveG.statusDetail || 'Live',
        gameId: liveG.id,
        boxSport: 'nba'
      });
    }
    for (const g of (data?.schedule?.recentGames || []).slice(0, 4)) {
      recentResults.push({
        teamKey,
        teamName,
        sport: 'NBA',
        date: g.date,
        isLive: false,
        outcome: g.won ? 'W' : 'L',
        title: `${teamName} ${g.isHome ? 'vs' : '@'} ${g.opponent?.name || g.opponent?.shortName || ''}`,
        scoreText: `${g.detScore}–${g.oppScore}`,
        sub: 'NBA · Final',
        gameId: g.id,
        boxSport: 'nba'
      });
    }
  };
  pushRecentNba('pistons', 'Detroit Pistons', pistons);
  pushRecentNba('warriors', 'Golden State Warriors', warriors);

  const pushRecentNfl = (teamKey, teamName, data) => {
    const liveG = data?.scoreboard?.teamGame || data?.scoreboard?.lionsGame;
    if (liveG?.state === 'in') {
      recentResults.push({
        teamKey,
        teamName,
        sport: 'NFL',
        date: liveG.date,
        isLive: true,
        outcome: 'LIVE',
        title: `${liveG.away.abbr} ${liveG.away.score} — ${liveG.home.abbr} ${liveG.home.score}`,
        scoreText: `${liveG.away.score}–${liveG.home.score}`,
        sub: liveG.statusDetail || 'Live',
        gameId: liveG.id,
        boxSport: 'nfl'
      });
    }
    for (const g of (data?.schedule?.recentGames || []).slice(0, 3)) {
      recentResults.push({
        teamKey,
        teamName,
        sport: 'NFL',
        date: g.date,
        isLive: false,
        outcome: g.won ? 'W' : 'L',
        title: `${teamName} ${g.isHome ? 'vs' : '@'} ${g.opponent?.name || g.opponent?.shortName || ''}`,
        scoreText: `${g.detScore}–${g.oppScore}`,
        sub: `${g.weekText || 'NFL'} · Final`,
        gameId: g.id,
        boxSport: 'nfl'
      });
    }
  };
  pushRecentNfl('lions', 'Detroit Lions', lions);
  pushRecentNfl('niners', 'San Francisco 49ers', niners);

  if (manutd?.liveMatch) {
    const f = manutd.liveMatch;
    recentResults.push({
      teamKey: 'manutd',
      teamName: 'Manchester United',
      sport: 'EPL',
      date: f.date,
      isLive: true,
      outcome: 'LIVE',
      title: `Man Utd ${f.isHome ? 'vs' : '@'} ${f.opponent?.name || f.opponent?.shortName || ''}`,
      scoreText: f.scoreText || 'LIVE',
      sub: `${f.competition} · ${f.statusDetail || 'Live'}`,
      gameId: f.id,
      boxSport: 'soccer'
    });
  }
  for (const f of (manutd?.recent || []).slice(0, 4)) {
    const parts = String(f.scoreText || '').split('–').map(Number);
    const outcome = parts.length === 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])
      ? (parts[0] > parts[1] ? 'W' : parts[0] < parts[1] ? 'L' : 'D')
      : (f.won === true ? 'W' : f.won === false ? 'L' : 'D');
    recentResults.push({
      teamKey: 'manutd',
      teamName: 'Manchester United',
      sport: 'EPL',
      date: f.date,
      isLive: false,
      outcome,
      title: `Man Utd ${f.isHome ? 'vs' : '@'} ${f.opponent?.name || f.opponent?.shortName || ''}`,
      scoreText: f.scoreText || 'Final',
      sub: `${f.competition || 'Premier League'} · FT`,
      gameId: f.id,
      boxSport: 'soccer'
    });
  }

  if (india?.liveMatch) {
    const c = india.liveMatch;
    recentResults.push({
      teamKey: 'india',
      teamName: "India Men's Cricket",
      sport: c.format || 'Cricket',
      date: c.date,
      isLive: true,
      outcome: 'LIVE',
      title: c.matchLabel,
      scoreText: c.scoreLine || c.status || 'LIVE',
      sub: c.status || `${c.format || 'Cricket'} · Live`,
      gameId: c.matchId || null,
      boxSport: c.matchId ? 'cricket' : null
    });
  }
  for (const c of (india?.recent || []).slice(0, 4)) {
    recentResults.push({
      teamKey: 'india',
      teamName: "India Men's Cricket",
      sport: c.format || 'Cricket',
      date: c.date,
      isLive: false,
      outcome: c.outcome || (c.won === true ? 'W' : c.won === false ? 'L' : 'FT'),
      title: c.matchLabel,
      scoreText: c.scoreLine || c.result || 'Final',
      sub: c.status || `${c.format || 'Cricket'} · ${c.series || ''}`,
      gameId: c.matchId || null,
      boxSport: c.matchId ? 'cricket' : null
    });
  }

  if (srh?.liveMatch) {
    const c = srh.liveMatch;
    recentResults.push({
      teamKey: 'srh',
      teamName: 'Sunrisers Hyderabad',
      sport: 'IPL',
      date: c.date,
      isLive: true,
      outcome: 'LIVE',
      title: c.matchLabel,
      scoreText: c.scoreLine || c.status || 'LIVE',
      sub: c.status || 'IPL · Live',
      gameId: c.matchId || null,
      boxSport: c.matchId ? 'cricket' : null
    });
  }
  for (const c of (srh?.recent || []).slice(0, 2)) {
    recentResults.push({
      teamKey: 'srh',
      teamName: 'Sunrisers Hyderabad',
      sport: 'IPL',
      date: c.date,
      isLive: false,
      outcome: c.outcome || (c.won === true ? 'W' : c.won === false ? 'L' : 'FT'),
      title: c.matchLabel,
      scoreText: c.scoreLine || c.status || 'Final',
      sub: c.status || `${c.series || 'IPL'}`,
      gameId: c.matchId || null,
      boxSport: c.matchId ? 'cricket' : null
    });
  }

  recentResults.sort((a, b) => {
    if (a.isLive && !b.isLive) return -1;
    if (!a.isLive && b.isLive) return 1;
    return new Date(b.date) - new Date(a.date);
  });

  // Unified multi-team breaking news wire
  const pistonsNews = (pistons?.topNews || []).slice(0, 8).map((a) => ({ ...a, teamKey: 'pistons', teamLabel: 'Pistons' }));
  const warriorsNews = (warriors?.topNews || []).slice(0, 8).map((a) => ({ ...a, teamKey: 'warriors', teamLabel: 'Warriors' }));
  const lionsNews = (lions?.topNews || []).slice(0, 8).map((a) => ({ ...a, teamKey: 'lions', teamLabel: 'Lions' }));
  const ninersNews = (niners?.topNews || []).slice(0, 8).map((a) => ({ ...a, teamKey: 'niners', teamLabel: '49ers' }));
  const unifiedNews = dedupeNews([
    ...pistonsNews,
    ...warriorsNews,
    ...lionsNews,
    ...ninersNews,
    ...(manutd?.news || []).slice(0, 8),
    ...(india?.news || []).slice(0, 8),
    ...(srh?.news || []).slice(0, 8)
  ]).slice(0, 50);

  return {
    teams: {
      pistons: {
        key: 'pistons',
        name: 'Detroit Pistons',
        shortName: 'Pistons',
        sport: 'NBA',
        hasFullCorner: true,
        logo: pistons?.team?.logo || 'https://a.espncdn.com/i/teamlogos/nba/500/det.png',
        record: pistons?.team?.record || '',
        standingBadge: pistons?.standings?.pistonsStanding ? `#${pistons.standings.pistonsStanding.seed} East · Diff ${pistons.standings.pistonsStanding.diff}` : (pistons?.team?.standingSummary || ''),
        liveMatch: pistons?.scoreboard?.pistonsGame?.state === 'in' ? pistons.scoreboard.pistonsGame : null,
        nextMatch: pistons?.schedule?.nextGame || null,
        lastMatch: pistons?.schedule?.lastGame || null,
        topHeadline: pistonsNews[0] || null
      },
      warriors: {
        key: 'warriors',
        name: 'Golden State Warriors',
        shortName: 'Warriors',
        sport: 'NBA',
        hasFullCorner: true,
        logo: warriors?.team?.logo || 'https://a.espncdn.com/i/teamlogos/nba/500/gs.png',
        record: warriors?.team?.record || '',
        standingBadge: warriors?.standings?.teamStanding ? `#${warriors.standings.teamStanding.seed} West · Diff ${warriors.standings.teamStanding.diff}` : (warriors?.team?.standingSummary || ''),
        liveMatch: warriors?.scoreboard?.teamGame?.state === 'in' ? warriors.scoreboard.teamGame : null,
        nextMatch: warriors?.schedule?.nextGame || null,
        lastMatch: warriors?.schedule?.lastGame || null,
        topHeadline: warriorsNews[0] || null
      },
      lions: {
        key: 'lions',
        name: 'Detroit Lions',
        shortName: 'Lions',
        sport: 'NFL',
        hasFullCorner: true,
        logo: lions?.team?.logo || 'https://a.espncdn.com/i/teamlogos/nfl/500/det.png',
        record: lions?.team?.record || '',
        standingBadge: lions?.standings?.lionsStanding ? `#${lions.standings.lionsStanding.seed} NFC · Diff ${lions.standings.lionsStanding.diff}` : (lions?.team?.standingSummary || ''),
        liveMatch: lions?.scoreboard?.lionsGame?.state === 'in' ? lions.scoreboard.lionsGame : null,
        nextMatch: lions?.schedule?.nextGame || null,
        lastMatch: lions?.schedule?.lastGame || null,
        topHeadline: lionsNews[0] || null
      },
      niners: {
        key: 'niners',
        name: 'San Francisco 49ers',
        shortName: '49ers',
        sport: 'NFL',
        hasFullCorner: true,
        logo: niners?.team?.logo || 'https://a.espncdn.com/i/teamlogos/nfl/500/sf.png',
        record: niners?.team?.record || '',
        standingBadge: niners?.standings?.teamStanding ? `#${niners.standings.teamStanding.seed} NFC · Diff ${niners.standings.teamStanding.diff}` : (niners?.team?.standingSummary || ''),
        liveMatch: niners?.scoreboard?.teamGame?.state === 'in' ? niners.scoreboard.teamGame : null,
        nextMatch: niners?.schedule?.nextGame || null,
        lastMatch: niners?.schedule?.lastGame || null,
        topHeadline: ninersNews[0] || null
      },
      manutd: { ...manutd, hasFullCorner: true, topHeadline: manutd?.news?.[0] || null },
      india: { ...india, hasFullCorner: true, topHeadline: india?.news?.[0] || null },
      srh: { ...srh, hasFullCorner: true, topHeadline: srh?.news?.[0] || null }
    },
    calendar: calendar.slice(0, 22),
    recentResults: recentResults.slice(0, 18),
    news: unifiedNews,
    updatedAt: new Date().toISOString()
  };
}

module.exports = {
  fetchManUtdSummary,
  fetchIndiaCricketSummary,
  fetchSrhSummary,
  buildUnifiedHub
};
