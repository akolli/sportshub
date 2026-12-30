// Full Free-API Engine for Manchester United (ESPN Soccer + Polymarket + YouTube + Podcasts + r/reddevils + Guardian/ESPN News + 2026-27 Wages)

const { XMLParser } = require('fast-xml-parser');
const { recordOddsPoint, recordFuturesPoint, safeGetDoc, safeSetDoc, safeListCollection } = require('./firestore');
const { curateTeamVideos, fetchOfficialChannelRss } = require('./videoQuality');

const MAN_UTD_ID = '360';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const xmlParser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_', textNodeName: '#text', trimValues: true, processEntities: { enabled: true, maxTotalExpansions: 50000, maxEntityCount: 50000 } });

const MUFC_KEYWORDS = [
  'man utd', 'man united', 'manchester united', 'mufc', 'old trafford', 'red devils',
  'bruno fernandes', 'kobbie mainoo', 'amad diallo', 'benjamin sesko', 'matheus cunha',
  'bryan mbeumo', 'matthijs de ligt', 'leny yoro', 'lisandro martinez', 'michael carrick',
  'manuel ugarte', 'patrick dorgu', 'diogo dalot', 'joshua zirkzee', 'mason mount'
];

const MUFC_HIGHLIGHT_PLAYERS = [
  'Bruno Fernandes', 'Benjamin Sesko', 'Amad Diallo', 'Matheus Cunha',
  'Bryan Mbeumo', 'Kobbie Mainoo', 'Leny Yoro', 'Matthijs de Ligt',
  'Lisandro Martinez', 'Patrick Dorgu'
];

const MUFC_PODCASTS = [
  { appleId: '1495072403', name: 'Talk of the Devils', hosts: 'Laurie Whitwell, Carl Anka & Andy Mitten', type: 'team' },
  { appleId: '1701022490', name: 'The Rest Is Football', hosts: 'Gary Lineker, Alan Shearer & Micah Richards', type: 'national' },
  { appleId: '1267958765', name: 'The Totally Football Show', hosts: 'James Richardson & Guests', type: 'national' },
  { appleId: '188674007', name: 'Guardian Football Weekly', hosts: 'Max Rushden & Barry Glendenning', type: 'national' }
];

const MUFC_BEAT_REPORTERS = [
  { name: 'Laurie Whitwell', outlet: 'The Athletic', role: 'Man Utd Correspondent', x: 'https://x.com/lauriewhitwell', bsky: 'https://bsky.app/search?q=laurie+whitwell+united' },
  { name: 'David Ornstein', outlet: 'The Athletic', role: 'Premier League Insider', x: 'https://x.com/David_Ornstein', bsky: 'https://bsky.app/search?q=ornstein+man+utd' },
  { name: 'Simon Stone', outlet: 'BBC Sport', role: 'Chief Football News Reporter', x: 'https://x.com/sistoney67', bsky: 'https://bsky.app/search?q=simon+stone+man+utd' },
  { name: 'Andy Mitten', outlet: 'United We Stand / The Athletic', role: 'Man Utd Journalist', x: 'https://x.com/AndyMitten', bsky: 'https://bsky.app/search?q=andy+mitten+united' },
  { name: 'Carl Anka', outlet: 'The Athletic', role: 'Tactics & Man Utd Writer', x: 'https://x.com/Ankaman616', bsky: 'https://bsky.app/search?q=carl+anka+united' },
  { name: 'Fabrizio Romano', outlet: 'Transfer Insider', role: 'Global Transfer News', x: 'https://x.com/FabrizioRomano', bsky: 'https://bsky.app/search?q=fabrizio+man+utd' }
];

const MANUTD_WAGES_2026_27 = {
  season: '2026-27',
  sourceNote: '2026-27 Manchester United estimated weekly wages & contract commitments (GBP £)',
  thresholds: {
    weeklyBill: 2590000,
    annualBill: 134680000,
    psrHeadroom: 42000000,
    uclRevenueBoost: 65000000,
    squadSize: 23,
    manager: 'Mauricio Pochettino'
  },
  payroll: [
    { player: 'Bruno Fernandes', pos: 'AM', age: 32, weekly: 300000, annual: 15600000, expires: '2028', status: 'Club Captain', notes: 'Primary creator & set-piece leader' },
    { player: 'Benjamin Sesko', pos: 'ST', age: 23, weekly: 200000, annual: 10400000, expires: '2030', status: 'Marquee Core', notes: 'Long-term #9 centerpiece' },
    { player: 'Matthijs de Ligt', pos: 'CB', age: 27, weekly: 195000, annual: 10140000, expires: '2029', status: 'Starter Core', notes: 'Defensive anchor' },
    { player: 'Matheus Cunha', pos: 'FW', age: 27, weekly: 180000, annual: 9360000, expires: '2030', status: 'Marquee Core', notes: 'Versatile attacking forward' },
    { player: 'Bryan Mbeumo', pos: 'RW', age: 27, weekly: 150000, annual: 7800000, expires: '2030', status: 'Starter Core', notes: 'Direct right-sided goal threat' },
    { player: 'Kobbie Mainoo', pos: 'CM', age: 21, weekly: 150000, annual: 7800000, expires: '2030', status: 'Academy Core', notes: 'Homegrown midfield engine (100% PSR pure profit asset)' },
    { player: 'Mason Mount', pos: 'AM', age: 27, weekly: 150000, annual: 7800000, expires: '2028', status: 'Trade / PSR Watch', notes: 'High wage; injury availability watch' },
    { player: 'Luke Shaw', pos: 'LB', age: 31, weekly: 150000, annual: 7800000, expires: '2027', status: 'Expiring 2027', notes: 'Final year of contract' },
    { player: 'Harry Maguire', pos: 'CB', age: 33, weekly: 150000, annual: 7800000, expires: '2027', status: 'Expiring 2027', notes: 'Veteran CB; expiring deal' },
    { player: 'Noussair Mazraoui', pos: 'RB', age: 29, weekly: 135000, annual: 7020000, expires: '2028', status: 'Starter', notes: 'Two-sided fullback' },
    { player: 'Amad Diallo', pos: 'RW', age: 24, weekly: 120000, annual: 6240000, expires: '2030', status: 'Core Extension', notes: 'Electric wide creator' },
    { player: 'Lisandro Martinez', pos: 'CB', age: 28, weekly: 120000, annual: 6240000, expires: '2028', status: 'Starter Core', notes: 'Left-footed ball-playing CB' },
    { player: 'Manuel Ugarte', pos: 'DM', age: 25, weekly: 120000, annual: 6240000, expires: '2029', status: 'Rotation / PSR', notes: 'Ball-winning defensive midfielder' },
    { player: 'Leny Yoro', pos: 'CB', age: 21, weekly: 115000, annual: 5980000, expires: '2029', status: 'Youth Core', notes: 'Generational CB prospect' },
    { player: 'Joshua Zirkzee', pos: 'ST', age: 25, weekly: 105000, annual: 5460000, expires: '2029', status: 'Trade Watch', notes: 'Link-up forward; Serie A transfer links' },
    { player: 'Diogo Dalot', pos: 'RB', age: 27, weekly: 85000, annual: 4420000, expires: '2028', status: 'Value Starter', notes: 'High-availability fullback' },
    { player: 'Senne Lammens', pos: 'GK', age: 24, weekly: 60000, annual: 3120000, expires: '2030', status: 'Value Starter', notes: 'Young goalkeeper on team-friendly wages' },
    { player: 'Patrick Dorgu', pos: 'LB/WB', age: 22, weekly: 40000, annual: 2080000, expires: '2030', status: 'Youth Core', notes: 'Athletic left wing-back' },
    { player: 'Ayden Heaven', pos: 'CB', age: 20, weekly: 25000, annual: 1300000, expires: '2029', status: 'Academy / Youth', notes: 'Emerging young defender' },
    { player: 'Chido Obi', pos: 'ST', age: 19, weekly: 15000, annual: 780000, expires: '2029', status: 'Academy / Youth', notes: 'Prolific youth striker' }
  ],
  transferWindows: [
    { window: 'January 2027', priority: 'Central Midfield (#6/#8) & Left-Back Depth', budgetNote: 'Flexible via loan/sales; £42M PSR room', targets: 'Dynamic box-to-box midfielder, squad depth' },
    { window: 'Summer 2027', priority: 'Expiring Wage Reset (Shaw/Maguire)', budgetNote: '£15.6M/yr frees up automatically + UCL qualification swing', targets: 'Elite DM, backup striker, CB succession' }
  ],
  updatedAt: new Date().toISOString()
};

let mufcPodCache = null;
let mufcPodCachedAt = 0;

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
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, ' ')
    .replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}
function parseDateSafe(d) {
  const p = new Date(d || 0);
  return Number.isNaN(p.getTime()) ? new Date(0).toISOString() : p.toISOString();
}
function safeNum(v, fb = 0) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : fb;
  if (v === null || v === undefined || v === '') return fb;
  const n = Number(String(v).replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : fb;
}
function isUnitedHeadline(title) {
  if (!title) return false;
  if (/[\u0400-\u04FF\u0600-\u06FF\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/.test(title)) return false;
  const lower = title.toLowerCase();
  return MUFC_KEYWORDS.some((k) => lower.includes(k)) || /\bunited\b/.test(lower);
}
function parseDurationMinutes(dur) {
  if (!dur) return 0;
  const parts = String(dur).trim().split(':').map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 3) return parts[0] * 60 + parts[1];
  if (parts.length === 2) return parts[0];
  return 0;
}
function formatDuration(raw) {
  if (!raw) return '';
  const str = String(raw).trim();
  const secs = str.includes(':') ? tsToSec(str) : Number(str);
  if (!Number.isFinite(secs) || secs <= 0) return '';
  const h = Math.floor(secs / 3600);
  const m = Math.max(1, Math.round((secs % 3600) / 60));
  if (h > 0 && m === 60) return `${h + 1}h`;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

async function fetchJson(url, timeoutMs = 8500) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}
async function fetchText(url, timeoutMs = 8500) {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

async function fetchRssItems(url, sourceName, tier = 'beat') {
  try {
    const xml = await fetchText(url);
    const doc = xmlParser.parse(xml);
    const ch = doc?.rss?.channel;
    if (ch) {
      return asArray(ch.item).map((item) => {
        let title = stripHtml(textVal(item.title));
        const dash = title.lastIndexOf(' - ');
        if (dash > 25 && title.length - dash < 42) title = title.slice(0, dash).trim();
        return {
          title,
          link: textVal(item.link),
          pubDate: parseDateSafe(item.pubDate),
          description: stripHtml(textVal(item.description || item['content:encoded'])).slice(0, 260),
          source: stripHtml(textVal(item.source)) || sourceName,
          author: stripHtml(textVal(item['dc:creator'] || item.author || sourceName)),
          tier,
          image: item['media:content']?.['@_url'] || item['media:thumbnail']?.['@_url'] || ''
        };
      }).filter((x) => x.title && x.link);
    }
  } catch { /* ignore */ }
  return [];
}

// 1. TEAM, SCHEDULE, SCOREBOARD & MATCH SUMMARY
async function fetchManUtdTeamInfo() {
  const data = await fetchJson(`https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/teams/${MAN_UTD_ID}`);
  const t = data?.team || {};
  return {
    id: MAN_UTD_ID,
    name: t.displayName || 'Manchester United',
    shortName: 'Man Utd',
    logo: t.logos?.[0]?.href || 'https://a.espncdn.com/i/teamlogos/soccer/500/360.png',
    record: t.record?.items?.[0]?.summary || '',
    standingSummary: t.standingSummary || 'Premier League',
    manager: 'Mauricio Pochettino'
  };
}

async function fetchManUtdSchedule() {
  const leagues = [
    { slug: 'eng.1', label: 'Premier League' },
    { slug: 'uefa.champions', label: 'Champions League' },
    { slug: 'eng.fa', label: 'FA Cup' }
  ];
  const fetches = [];
  for (const l of leagues) {
    fetches.push(fetchJson(`https://site.api.espn.com/apis/site/v2/sports/soccer/${l.slug}/teams/${MAN_UTD_ID}/schedule`).then((d) => ({ l, d })).catch(() => ({ l, d: null })));
    fetches.push(fetchJson(`https://site.api.espn.com/apis/site/v2/sports/soccer/${l.slug}/teams/${MAN_UTD_ID}/schedule?fixture=true`).then((d) => ({ l, d })).catch(() => ({ l, d: null })));
  }
  const responses = await Promise.all(fetches);

  const byId = new Map();
  responses.forEach(({ l, d: data }) => {
    const compLabel = l.label;
    for (const ev of data?.events || []) {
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
      const uNum = safeNum(utdScore, -1);
      const oNum = safeNum(oppScore, -1);
      const outcome = completed ? (uNum > oNum ? 'W' : uNum < oNum ? 'L' : 'D') : null;

      byId.set(ev.id, {
        id: ev.id,
        leagueSlug: l.slug,
        competition: ev.league?.shortName || compLabel,
        date: ev.date,
        isHome: utd.homeAway === 'home',
        state,
        completed,
        statusDetail: comp.status?.type?.shortDetail || '',
        venue: comp.venue?.fullName || (utd.homeAway === 'home' ? 'Old Trafford' : ''),
        broadcasts: [
          ...(comp.broadcasts || []).flatMap((b) => b.names || []),
          ...(comp.geoBroadcasts || []).map((b) => b.media?.shortName || b.media?.name)
        ].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).slice(0, 2),
        utdScore: utdScore !== undefined && utdScore !== null ? String(utdScore) : '',
        oppScore: oppScore !== undefined && oppScore !== null ? String(oppScore) : '',
        outcome,
        resultText: completed ? `${outcome} ${utdScore}-${oppScore}` : '',
        opponent: {
          id: opp.team?.id || '',
          abbr: opp.team?.abbreviation || '',
          name: opp.team?.displayName || '',
          shortName: opp.team?.shortDisplayName || '',
          logo: opp.team?.logos?.[0]?.href || opp.team?.logo || ''
        }
      });
    }
  });

  const all = Array.from(byId.values()).sort((a, b) => new Date(a.date) - new Date(b.date));
  const completed = all.filter((g) => g.completed);
  const live = all.filter((g) => g.state === 'in');
  const upcoming = all.filter((g) => !g.completed && g.state !== 'in');
  const form5 = completed.slice(-5).map((g) => g.outcome).join('-');

  return {
    liveGame: live[0] || null,
    nextGame: upcoming[0] || null,
    lastGame: completed[completed.length - 1] || null,
    recentGames: completed.slice(-12).reverse(),
    upcomingGames: upcoming.slice(0, 14),
    form5: form5 || '—',
    updatedAt: new Date().toISOString()
  };
}

async function fetchEplScoreboard() {
  const data = await fetchJson('https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard');
  const matches = (data?.events || []).map((ev) => {
    const comp = ev.competitions?.[0];
    const home = comp?.competitors?.find((c) => c.homeAway === 'home');
    const away = comp?.competitors?.find((c) => c.homeAway === 'away');
    if (!home || !away) return null;
    return {
      id: ev.id,
      date: ev.date,
      state: ev.status?.type?.state || 'pre',
      statusDetail: ev.status?.type?.shortDetail || '',
      home: { id: home.team?.id, abbr: home.team?.abbreviation, name: home.team?.shortDisplayName, logo: home.team?.logo, score: home.score ?? '' },
      away: { id: away.team?.id, abbr: away.team?.abbreviation, name: away.team?.shortDisplayName, logo: away.team?.logo, score: away.score ?? '' }
    };
  }).filter(Boolean);
  const utdGame = matches.find((m) => String(m.home.id) === MAN_UTD_ID || String(m.away.id) === MAN_UTD_ID) || null;
  return { utdGame, matches, updatedAt: new Date().toISOString() };
}

async function fetchManUtdMatchSummary(eventId, leagueSlug = 'eng.1') {
  const data = await fetchJson(`https://site.api.espn.com/apis/site/v2/sports/soccer/${leagueSlug}/summary?event=${encodeURIComponent(eventId)}`);
  const comp = data?.header?.competitions?.[0];
  const competitors = (comp?.competitors || []).map((c) => ({
    id: c.team?.id,
    abbr: c.team?.abbreviation,
    name: c.team?.displayName,
    logo: c.team?.logos?.[0]?.href || '',
    homeAway: c.homeAway,
    score: c.score ?? ''
  }));

  const teamStats = (data?.boxscore?.teams || []).map((t) => {
    const m = {};
    for (const s of t.statistics || []) m[s.name] = s.displayValue;
    return {
      abbr: t.team?.abbreviation || '',
      name: t.team?.displayName || '',
      possession: m.possessionPct || '-',
      shots: m.totalShots || '-',
      shotsOnTarget: m.shotsOnTarget || '-',
      corners: m.wonCorners || '-',
      fouls: m.foulsCommitted || '-',
      yellowCards: m.yellowCards || '0',
      redCards: m.redCards || '0',
      passAccuracy: m.passPct || m.accuratePasses || '-'
    };
  });

  const keyEvents = (data?.keyEvents || []).map((ke) => ({
    clock: ke.clock?.displayValue || '',
    type: ke.type?.text || '',
    team: ke.team?.displayName || '',
    text: ke.text || ''
  }));

  const rosters = (data?.rosters || []).map((r) => ({
    teamName: r.team?.displayName || '',
    formation: r.formation || '',
    starters: (r.roster || []).filter((p) => p.starter).map((p) => ({
      name: p.athlete?.displayName || '',
      jersey: p.jersey || '',
      pos: p.position?.abbreviation || '',
      subbedOut: Boolean(p.subbedOut)
    }))
  }));

  return {
    id: String(eventId),
    date: comp?.date || '',
    status: comp?.status?.type?.shortDetail || '',
    venue: data?.gameInfo?.venue?.fullName || '',
    competitors,
    teamStats,
    keyEvents,
    rosters,
    odds: data?.odds || [],
    updatedAt: new Date().toISOString()
  };
}

async function fetchEplStandings() {
  const data = await fetchJson('https://site.api.espn.com/apis/v2/sports/soccer/eng.1/standings');
  const entries = (data?.children?.[0]?.standings?.entries || []).map((e) => {
    const m = {};
    for (const st of e.stats || []) { m[st.name] = st.displayValue ?? st.value; m[`n_${st.name}`] = st.value; }
    return {
      teamId: String(e.team?.id || ''),
      abbr: e.team?.abbreviation || '',
      name: e.team?.displayName || '',
      shortName: e.team?.shortDisplayName || '',
      logo: e.team?.logos?.[0]?.href || '',
      isManUtd: String(e.team?.id) === MAN_UTD_ID || (e.team?.abbreviation || '').toUpperCase() === 'MUN',
      rank: safeNum(m.n_rank, 99),
      mp: safeNum(m.n_gamesPlayed, 0),
      w: safeNum(m.n_wins, 0),
      d: safeNum(m.n_ties, 0),
      l: safeNum(m.n_losses, 0),
      gf: safeNum(m.n_pointsFor, 0),
      ga: safeNum(m.n_pointsAgainst, 0),
      gd: m.pointDifferential || '0',
      gdNum: safeNum(m.n_pointDifferential, 0),
      pts: safeNum(m.n_points, 0)
    };
  }).sort((a, b) => a.rank - b.rank || b.pts - a.pts);

  return {
    table: entries,
    manUtdStanding: entries.find((t) => t.isManUtd) || null,
    updatedAt: new Date().toISOString()
  };
}

async function fetchManUtdRosterAndStats() {
  const data = await fetchJson(`https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/teams/${MAN_UTD_ID}/roster`);
  const athletes = data?.athletes || [];
  const players = athletes.map((a) => {
    const stMap = {};
    for (const cat of a.statistics?.splits?.categories || []) {
      for (const s of cat.stats || []) stMap[s.name] = s.value;
    }
    const apps = safeNum(stMap.appearances, 0);
    const starts = safeNum(stMap.starts, 0);
    const goals = safeNum(stMap.totalGoals, 0);
    const assists = safeNum(stMap.goalAssists, 0);
    const shots = safeNum(stMap.totalShots, 0);
    const sot = safeNum(stMap.shotsOnTarget, 0);
    const mins = safeNum(stMap.minutes, apps * 72);
    const yc = safeNum(stMap.yellowCards, 0);
    const rc = safeNum(stMap.redCards, 0);
    const saves = safeNum(stMap.saves, 0);
    const ga = goals + assists;
    const per90 = mins >= 90 ? (90 / mins) : 0;

    return {
      id: String(a.id),
      name: a.displayName || '',
      jersey: a.jersey || '',
      position: a.position?.abbreviation || a.position?.name || '',
      age: a.age || null,
      citizenship: a.citizenship || '',
      headshot: a.headshot?.href || 'https://a.espncdn.com/i/teamlogos/soccer/500/360.png',
      stats: {
        apps, starts, goals, assists, ga, shots, sot, yc, rc, saves,
        shotAcc: shots > 0 ? Number(((sot / shots) * 100).toFixed(1)) : 0,
        ga90: per90 > 0 ? Number((ga * per90).toFixed(2)) : 0,
        g90: per90 > 0 ? Number((goals * per90).toFixed(2)) : 0
      }
    };
  }).sort((a, b) => b.stats.ga - a.stats.ga || b.stats.apps - a.stats.apps);

  // Pull live Man Utd injury news via Google News RSS
  const injuryNews = await fetchRssItems(
    'https://news.google.com/rss/search?q=%22Manchester+United%22+(injury+OR+injured+OR+doubt+OR+suspended+OR+team+news)+when:7d&hl=en-US&gl=US&ceid=US:en',
    'Injury Wire',
    'injury'
  );

  return {
    players,
    injuryUpdates: injuryNews.filter((a) => isUnitedHeadline(a.title)).slice(0, 8),
    updatedAt: new Date().toISOString()
  };
}

// 2. BETTING MARKETS & POLYMARKET PROGRESSION
async function collectAndGetManUtdMarkets(scheduleData) {
  const futures = [];
  const seen = new Set();
  const urls = [
    'https://gamma-api.polymarket.com/events?active=true&closed=false&limit=70&tag_slug=premier-league',
    'https://gamma-api.polymarket.com/events?active=true&closed=false&limit=60&tag_slug=soccer'
  ];

  for (const url of urls) {
    try {
      const payload = await fetchJson(url, 8000);
      for (const item of Array.isArray(payload) ? payload : []) {
        const subMarkets = Array.isArray(item.markets) ? item.markets : [item];
        for (const m of subMarkets) {
          const text = `${item.title || ''} ${m.question || ''} ${m.groupItemTitle || ''}`.toLowerCase();
          if (!text.includes('manchester united') && !text.includes('man utd') && !text.includes('man united')) continue;
          const id = String(m.id || m.conditionId || m.slug || m.question);
          if (seen.has(id)) continue;
          seen.add(id);

          let outcomes = [], prices = [];
          try {
            outcomes = typeof m.outcomes === 'string' ? JSON.parse(m.outcomes) : (m.outcomes || []);
            prices = typeof m.outcomePrices === 'string' ? JSON.parse(m.outcomePrices) : (m.outcomePrices || []);
          } catch { /* ignore */ }

          let prob = null;
          const uIdx = outcomes.findIndex((o) => String(o).toLowerCase().includes('united') || String(o).toLowerCase().includes('utd'));
          const idx = uIdx >= 0 ? uIdx : Math.max(0, outcomes.findIndex((o) => String(o).toLowerCase() === 'yes'));
          if (prices[idx] !== undefined) prob = Number(prices[idx]) * 100;
          if (prob === null || !Number.isFinite(prob) || prob < 0.2 || prob > 99.8) continue;

          const isGame = text.includes(' vs ') || text.includes(' v ');
          let category = isGame ? 'match' : (text.includes('relegat') ? 'relegation' : text.includes('top 4') || text.includes('champions league') ? 'europe' : text.includes('winner') || text.includes('title') ? 'title' : 'futures');
          const d1 = typeof m.oneDayPriceChange === 'number' ? m.oneDayPriceChange * 100 : null;
          const w1 = typeof m.oneWeekPriceChange === 'number' ? m.oneWeekPriceChange * 100 : null;
          const title = m.groupItemTitle && item.title && !m.question?.toLowerCase().includes('united') ? `${item.title}: ${m.groupItemTitle}` : (m.question || item.title);

          const rec = await recordFuturesPoint({
            marketId: `epl_poly_${id}`,
            title,
            category,
            latestProb: Number(prob.toFixed(1)),
            change24h: d1,
            oneDayAgoProb: d1 !== null ? Math.max(0.1, Math.min(99.9, prob - d1)) : null,
            oneWeekAgoProb: w1 !== null ? Math.max(0.1, Math.min(99.9, prob - w1)) : null,
            volume: Number(m.volumeNum || m.volume || (subMarkets.length === 1 ? item.volume : 0) || 0),
            url: item.slug ? `https://polymarket.com/event/${item.slug}` : 'https://polymarket.com/sports/soccer'
          });
          futures.push(rec);
        }
      }
    } catch { /* ignore */ }
  }

  // Pull ESPN match odds for next 3 fixtures
  const games = [];
  for (const g of (scheduleData?.upcomingGames || []).slice(0, 3)) {
    try {
      const sum = await fetchManUtdMatchSummary(g.id, g.leagueSlug || 'eng.1');
      const book = sum.odds?.[0] || null;
      const matchup = g.isHome ? `${g.opponent.abbr} @ MUN` : `MUN @ ${g.opponent.abbr}`;
      if (book) {
        const providerName = String(book.provider?.name || 'ESPN BET').replace(/\bDraft\s+Kings\b/gi, 'DraftKings');
        const utdMl = g.isHome ? book.homeTeamOdds?.moneyLine : book.awayTeamOdds?.moneyLine;
        const oppMl = g.isHome ? book.awayTeamOdds?.moneyLine : book.homeTeamOdds?.moneyLine;
        const drawMl = book.drawOdds?.moneyLine ?? null;
        const n = Number(utdMl);
        const winProb = Number.isFinite(n) && n !== 0 ? (n < 0 ? Number(((-n / (-n + 100)) * 100).toFixed(1)) : Number(((100 / (n + 100)) * 100).toFixed(1))) : null;
        const rec = await recordOddsPoint({
          gameId: `epl_${g.id}`,
          matchup,
          gameDate: g.date,
          opponent: g.opponent.name,
          opponentAbbr: g.opponent.abbr,
          opponentLogo: g.opponent.logo,
          isHome: g.isHome,
          status: g.state,
          provider: providerName
        }, {
          label: 'Current',
          spread: book.spread ?? null,
          total: book.overUnder ?? 2.5,
          detMl: utdMl ?? null,
          oppMl: oppMl ?? null,
          drawMl,
          detWinProb: winProb,
          source: providerName
        });
        games.push(rec);
      } else {
        games.push({ gameId: `epl_${g.id}`, matchup, gameDate: g.date, opponent: g.opponent.name, opponentAbbr: g.opponent.abbr, isHome: g.isHome, status: g.state, provider: 'Lines Pending', latest: null, points: [] });
      }
    } catch { /* ignore */ }
  }

  const storedFutures = futures.length ? futures : (await safeListCollection('futuresHistory', 25)).filter((f) => String(f.marketId || f.id).startsWith('epl_'));
  return { games, futures: storedFutures.slice(0, 12), updatedAt: new Date().toISOString() };
}

// 3. VIDEOS, PODCASTS, SOCIALS, NEWS
async function searchYouTubeLive(query, maxItems = 12) {
  try {
    const html = await fetchText(`https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&sp=EgIIBA%253D%253D`, 9000);
    const idx = html.indexOf('var ytInitialData = ');
    if (idx < 0) return [];
    const sub = html.slice(idx + 20);
    const end = sub.indexOf(';</script>');
    if (end < 0) return [];
    const data = JSON.parse(sub.slice(0, end));
    const sections = data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];
    const out = [];
    for (const sec of sections) {
      for (const it of sec?.itemSectionRenderer?.contents || []) {
        const vr = it.videoRenderer;
        if (!vr?.videoId) continue;
        const title = vr.title?.runs?.map((r) => r.text).join('') || '';
        const channel = vr.ownerText?.runs?.[0]?.text || 'YouTube';
        const lower = title.toLowerCase();
        const players = MUFC_HIGHLIGHT_PLAYERS.filter((p) => lower.includes(p.toLowerCase().split(' ').pop()));
        const category = lower.includes('tactics') || lower.includes('analysis') || lower.includes('podcast') || lower.includes('press conference') ? 'analysis'
          : (players.length && !lower.includes('highlights') ? 'player' : 'match');
        const duration = vr.lengthText?.simpleText || '';
        if (category !== 'analysis' && parseDurationMinutes(duration) >= 25) continue;
        const publishedLabel = vr.publishedTimeText?.simpleText || '';
        out.push({
          videoId: vr.videoId, title, channel,
          publishedLabel,
          publishedAt: estimateDateFromRelative(publishedLabel),
          duration,
          views: vr.shortViewCountText?.simpleText || '',
          thumbnail: `https://i.ytimg.com/vi/${vr.videoId}/hqdefault.jpg`,
          url: `https://www.youtube.com/watch?v=${vr.videoId}`,
          category, players
        });
        if (out.length >= maxItems) break;
      }
      if (out.length >= maxItems) break;
    }
    return out;
  } catch { return []; }
}

function estimateDateFromRelative(label) {
  const now = Date.now();
  if (!label) return new Date(now - 30 * 24 * 3600 * 1000).toISOString();
  const s = String(label).toLowerCase().trim();
  if (s.includes('just now') || s === 'live' || s.startsWith('live ')) return new Date(now).toISOString();
  const m = s.match(/(\d+)\s*(seconds?|secs?|s|minutes?|mins?|months?|mos?|mo|m|hours?|hrs?|h|days?|d|weeks?|wks?|w|years?|yrs?|y)\b/);
  if (!m) return new Date(now - 30 * 24 * 3600 * 1000).toISOString();
  const n = Number(m[1]);
  const u = m[2];
  let mult = 3600 * 1000;
  if (u === 's' || u.startsWith('sec')) mult = 1000;
  else if (u === 'mo' || u.startsWith('mo')) mult = 30 * 24 * 3600 * 1000;
  else if (u === 'm' || u.startsWith('min')) mult = 60 * 1000;
  else if (u === 'h' || u.startsWith('hr') || u.startsWith('hour')) mult = 3600 * 1000;
  else if (u === 'd' || u.startsWith('day')) mult = 24 * 3600 * 1000;
  else if (u === 'w' || u.startsWith('wk') || u.startsWith('week')) mult = 7 * 24 * 3600 * 1000;
  else if (u === 'y' || u.startsWith('yr') || u.startsWith('year')) mult = 365 * 24 * 3600 * 1000;
  return new Date(now - n * mult).toISOString();
}

async function fetchManUtdVideos() {
  const classifyMufc = (title) => {
    const lower = String(title || '').toLowerCase();
    const players = MUFC_HIGHLIGHT_PLAYERS.filter((p) => lower.includes(p.toLowerCase().split(' ').pop()));
    const category = lower.includes('tactics') || lower.includes('analysis') || lower.includes('podcast') || lower.includes('press conference') || lower.includes('post-match') || lower.includes('reaction') ? 'analysis'
      : (players.length && !lower.includes('highlights') ? 'player' : 'match');
    return { category, players };
  };
  const all = (await Promise.all([
    fetchOfficialChannelRss('UC6yW44UGJJBvYTlfC7CRg2Q', 'Manchester United', { maxItems: 12, classifyFn: classifyMufc }),
    fetchOfficialChannelRss('UCG5qGWdu8nIRZqJ_GgDwQ-w', 'Premier League', { keywords: MUFC_KEYWORDS, maxItems: 8, classifyFn: classifyMufc }),
    fetchOfficialChannelRss('UCqZQlzSHbVJrwrn5XvzrzcA', 'NBC Sports', { keywords: MUFC_KEYWORDS, maxItems: 8, classifyFn: classifyMufc }),
    fetchOfficialChannelRss('UCNAf1k0yIjyGu3k9BwAg3lg', 'Sky Sports Premier League', { keywords: MUFC_KEYWORDS, maxItems: 8, classifyFn: classifyMufc }),
    fetchOfficialChannelRss('UC6c1z7bA__85CIWZ_jpCK-Q', 'ESPN FC', { keywords: MUFC_KEYWORDS, maxItems: 8, classifyFn: classifyMufc }),
    fetchOfficialChannelRss('UCKYb1ehJKmwb6yPrVLCjvYQ', 'TNT Sports', { keywords: MUFC_KEYWORDS, maxItems: 6, classifyFn: classifyMufc }),
    fetchOfficialChannelRss('UCMmVPVb0BwSIOWVeDwlPocQ', 'The United Stand', { maxItems: 6, classifyFn: classifyMufc }),
    searchYouTubeLive('Manchester United highlights Premier League official', 12),
    searchYouTubeLive('Manchester United NBC Sports OR Sky Sports OR ESPN FC highlights', 10),
    searchYouTubeLive('Bruno Fernandes OR Amad Diallo OR Kobbie Mainoo Manchester United highlights', 8)
  ])).flat();

  const relevant = all.filter((v) => v?.videoId && (v.fromRss || MUFC_KEYWORDS.some((k) => `${v.title} ${v.channel}`.toLowerCase().includes(k))));
  const videos = curateTeamVideos(relevant, { maxItems: 28 });
  return { videos, playerFilters: MUFC_HIGHLIGHT_PLAYERS, updatedAt: new Date().toISOString() };
}

function tsToSec(ts) {
  const p = ts.split(':').map(Number);
  return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : (p.length === 2 ? p[0] * 60 + p[1] : 0);
}

function extractMufcSegments(title, rawDesc) {
  const clean = stripHtml(rawDesc);
  const lines = clean.split(/\r?\n|(?=\(?\b\d{1,2}:\d{2}(?::\d{2})?\)?)/).map((l) => l.trim()).filter(Boolean);
  const segments = [];
  const seen = new Set();
  const re = /(?:[\(\[]?)(\d{1,2}:\d{2}(?::\d{2})?)(?:[\)\]]?)/;
  for (const line of lines) {
    if (!MUFC_KEYWORDS.some((k) => line.toLowerCase().includes(k))) continue;
    const m = line.match(re);
    if (m) {
      const sec = tsToSec(m[1]);
      if (seen.has(sec)) continue;
      seen.add(sec);
      segments.push({ timestamp: m[1], seconds: sec, label: line.replace(re, '').replace(/^[\s\-–—:•|]+/, '').slice(0, 140) || 'Man Utd segment' });
    }
  }
  const full = `${title} ${clean}`.toLowerCase();
  const matchedTerms = MUFC_KEYWORDS.filter((k) => full.includes(k)).slice(0, 4);
  return { mentions: matchedTerms.length > 0, matchedTerms, segments: segments.slice(0, 5) };
}

async function fetchManUtdPodcasts() {
  if (!mufcPodCache || (Date.now() - mufcPodCachedAt) > 12 * 3600 * 1000) {
    try {
      const data = await fetchJson(`https://itunes.apple.com/lookup?id=${MUFC_PODCASTS.map((s) => s.appleId).join(',')}`);
      const byId = new Map((data.results || []).map((r) => [String(r.collectionId || r.trackId), r]));
      mufcPodCache = MUFC_PODCASTS.map((s) => {
        const r = byId.get(s.appleId) || {};
        return { ...s, feedUrl: r.feedUrl, artwork: r.artworkUrl600 || r.artworkUrl100 || '', appleUrl: r.collectionViewUrl || '' };
      }).filter((s) => s.feedUrl);
      mufcPodCachedAt = Date.now();
    } catch { /* keep old */ }
  }
  const shows = mufcPodCache || [];
  const batches = await Promise.all(shows.map(async (show) => {
    try {
      const doc = xmlParser.parse(await fetchText(show.feedUrl, 8500));
      const items = asArray(doc?.rss?.channel?.item).slice(0, show.type === 'team' ? 8 : 16);
      const eps = [];
      for (const it of items) {
        const title = stripHtml(textVal(it.title));
        const rawDesc = textVal(it['content:encoded'] || it.description || it['itunes:summary']);
        const analysis = extractMufcSegments(title, rawDesc);
        if (show.type === 'national' && !analysis.mentions) continue;
        eps.push({
          showName: show.name, hosts: show.hosts, type: show.type, title,
          description: stripHtml(rawDesc).slice(0, 300),
          audioUrl: it.enclosure?.['@_url'] || '',
          link: textVal(it.link) || show.appleUrl,
          pubDate: parseDateSafe(it.pubDate),
          duration: formatDuration(it['itunes:duration']),
          artwork: it['itunes:image']?.['@_href'] || show.artwork,
          segments: analysis.segments,
          matchedTerms: analysis.matchedTerms
        });
      }
      return eps;
    } catch { return []; }
  }));
  const all = batches.flat();
  return {
    shows: shows.map((s) => ({ name: s.name, hosts: s.hosts, type: s.type, artwork: s.artwork })),
    teamEpisodes: all.filter((e) => e.type === 'team').sort((a, b) => new Date(b.pubDate) - new Date(a.pubDate)).slice(0, 16),
    nationalMentions: all.filter((e) => e.type === 'national').sort((a, b) => new Date(b.pubDate) - new Date(a.pubDate)).slice(0, 16),
    updatedAt: new Date().toISOString()
  };
}

async function fetchManUtdSocials() {
  let reddit = [];
  try {
    const res = await fetch('https://www.reddit.com/r/reddevils/hot.json?limit=35&raw_json=1', {
      headers: { 'User-Agent': 'web:my-teams-hub:v1.0 (by /u/pistonscorner_app)' },
      signal: AbortSignal.timeout(8000)
    });
    if (res.ok) {
      const data = await res.json();
      reddit = (data?.data?.children || []).map((c) => c.data).filter((p) => p?.title).map((p) => {
        const text = `${p.title} ${p.link_flair_text || ''}`.toLowerCase();
        const isImg = p.post_hint === 'image' || /\.(jpg|jpeg|png|gif|webp)$/i.test(p.url || '');
        const category = text.includes('match thread') || text.includes('post-match') || text.includes('lineup') ? 'gamethread'
          : (text.includes('tier') || text.includes('transfer') || text.includes('rumor') || text.includes('bid') || text.includes('sign') ? 'trade'
          : (text.includes('meme') || isImg ? 'meme' : 'discussion'));
        return {
          id: p.id, title: p.title, author: p.author ? `u/${p.author}` : '', flair: p.link_flair_text || '',
          score: p.score || 0, comments: p.num_comments || 0, createdAt: new Date((p.created_utc || 0) * 1000).toISOString(),
          url: `https://www.reddit.com${p.permalink}`, selftext: (p.selftext || '').slice(0, 200),
          thumbnail: p.preview?.images?.[0]?.source?.url || (p.thumbnail?.startsWith('http') ? p.thumbnail : ''),
          category, stickied: Boolean(p.stickied)
        };
      });
    }
  } catch { /* fallback */ }
  if (!reddit.length) {
    reddit = (await fetchRssItems('https://www.reddit.com/r/reddevils/hot/.rss?limit=25', 'r/reddevils', 'reddit')).map((r, i) => ({
      id: `mr_${i}`, title: r.title, author: r.author, flair: '', score: null, comments: null,
      createdAt: r.pubDate, url: r.link, selftext: r.description.slice(0, 180), thumbnail: '', category: 'discussion', stickied: false
    }));
  }

  const transferRumors = (await fetchRssItems(
    'https://news.google.com/rss/search?q=%22Manchester+United%22+(transfer+OR+signing+OR+bid+OR+target+OR+loan)+when:14d&hl=en-US&gl=US&ceid=US:en',
    'Transfer Wire',
    'rumor'
  )).filter((a) => isUnitedHeadline(a.title));

  return { reddit, tradeRumors: transferRumors.slice(0, 14), beatDirectory: MUFC_BEAT_REPORTERS, updatedAt: new Date().toISOString() };
}

async function fetchManUtdNews() {
  const [espn, guardian, beatGoogle, bbcGoogle] = await Promise.all([
    fetchJson(`https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/news?team=${MAN_UTD_ID}&limit=16`).then((d) =>
      (d.articles || []).map((a) => ({ title: a.headline || '', link: a.links?.web?.href || '', pubDate: parseDateSafe(a.published), description: a.description || '', source: 'ESPN FC', tier: 'national', image: a.images?.[0]?.url || '' }))
    ).catch(() => []),
    fetchRssItems('https://www.theguardian.com/football/manchester-united/rss', 'The Guardian', 'beat'),
    fetchRssItems('https://news.google.com/rss/search?q=%22Manchester+United%22+(site:nytimes.com/athletic+OR+site:bbc.co.uk+OR+site:bbc.com+OR+site:skysports.com+OR+site:manchestereveningnews.co.uk)+when:10d&hl=en-US&gl=US&ceid=US:en', 'UK Football Beat', 'beat'),
    fetchRssItems('https://news.google.com/rss/search?q=%22Manchester+United%22+transfer+news+when:10d&hl=en-US&gl=US&ceid=US:en', 'Transfer Wire', 'rumor')
  ]);

  const seen = new Set();
  const articles = [...guardian, ...beatGoogle, ...espn, ...bbcGoogle].filter((a) => {
    if (!isUnitedHeadline(a.title)) return false;
    const k = a.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 48);
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  }).sort((a, b) => new Date(b.pubDate) - new Date(a.pubDate)).slice(0, 36);

  return { articles, reporters: MUFC_BEAT_REPORTERS, updatedAt: new Date().toISOString() };
}

async function getOrSeedManUtdCap() {
  const ex = await safeGetDoc('capAssets', 'manutd-2026-27');
  if (ex && Array.isArray(ex.payroll) && ex.payroll.length) {
    if (ex.thresholds?.manager === 'Michael Carrick') {
      ex.thresholds.manager = 'Mauricio Pochettino';
      safeSetDoc('capAssets', 'manutd-2026-27', ex).catch(() => {});
    }
    return ex;
  }
  await safeSetDoc('capAssets', 'manutd-2026-27', MANUTD_WAGES_2026_27);
  return MANUTD_WAGES_2026_27;
}

module.exports = {
  fetchManUtdTeamInfo,
  fetchManUtdSchedule,
  fetchEplScoreboard,
  fetchManUtdMatchSummary,
  fetchEplStandings,
  fetchManUtdRosterAndStats,
  collectAndGetManUtdMarkets,
  fetchManUtdVideos,
  fetchManUtdPodcasts,
  fetchManUtdSocials,
  fetchManUtdNews,
  getOrSeedManUtdCap
};
