// Dynamic Multi-League Team Catalog & Generic Free-API Data Engine
// Unlocks 180+ teams across NBA, NFL, Premier League, La Liga, Serie A, Bundesliga, Ligue 1, MLS, Intl Cricket & IPL.

const { XMLParser } = require('fast-xml-parser');
const { curateTeamVideos, fetchStaylivePortalVideos } = require('./videoQuality');
const {
  americanToImpliedProb,
  fetchTeamInfo,
  fetchScoreboard,
  fetchSchedule,
  fetchGameSummary,
  fetchStandings,
  fetchRosterAndStats
} = require('./espn');
const {
  fetchLionsTeamInfo,
  fetchLionsScoreboard,
  fetchLionsSchedule,
  fetchLionsGameSummary,
  fetchNflStandings,
  fetchLionsRosterAndStats
} = require('./lionsEspn');
const { fetchManUtdMatchSummary } = require('./manutd');
const {
  fetchCricbuzzTeamMatches,
  fetchCricketPolymarket,
  searchYouTubeCricket,
  fetchCricketPodcastsFor,
  fetchRedditSub,
  fetchRssItems: fetchCricketRss
} = require('./cricket');
const { recordOddsPoint, recordFuturesPoint } = require('./firestore');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  trimValues: true,
  processEntities: { enabled: true, maxTotalExpansions: 50000, maxEntityCount: 50000 }
});

const DEFAULT_TEAM_KEYS = ['pistons', 'warriors', 'lions', 'niners', 'manutd', 'india', 'srh'];

// Map curated team ESPN/Cricbuzz IDs to their rich built-in keys
const CURATED_ID_MAP = {
  'nba:8': 'pistons',
  'nba:9': 'warriors',
  'nfl:8': 'lions',
  'nfl:25': 'niners',
  'eng.1:360': 'manutd'
};

const ESPN_LEAGUES = [
  { id: 'nba', name: 'NBA', sport: 'nba', apiPath: 'basketball/nba', keyPrefix: 'nba' },
  { id: 'nfl', name: 'NFL', sport: 'nfl', apiPath: 'football/nfl', keyPrefix: 'nfl' },
  { id: 'eng.1', name: 'Premier League', sport: 'soccer', apiPath: 'soccer/eng.1', keyPrefix: 'eng1', ucl: true, cup: 'eng.fa', cupLabel: 'FA Cup' },
  { id: 'esp.1', name: 'La Liga', sport: 'soccer', apiPath: 'soccer/esp.1', keyPrefix: 'esp1', ucl: true, cup: 'esp.copa_del_rey', cupLabel: 'Copa del Rey' },
  { id: 'ita.1', name: 'Serie A', sport: 'soccer', apiPath: 'soccer/ita.1', keyPrefix: 'ita1', ucl: true, cup: 'ita.coppa_italia', cupLabel: 'Coppa Italia' },
  { id: 'ger.1', name: 'Bundesliga', sport: 'soccer', apiPath: 'soccer/ger.1', keyPrefix: 'ger1', ucl: true, cup: 'ger.dfb_pokal', cupLabel: 'DFB-Pokal' },
  { id: 'fra.1', name: 'Ligue 1', sport: 'soccer', apiPath: 'soccer/fra.1', keyPrefix: 'fra1', ucl: true },
  { id: 'usa.1', name: 'MLS', sport: 'soccer', apiPath: 'soccer/usa.1', keyPrefix: 'usa1', ucl: false }
];

const CRICKET_CATALOG_TEAMS = [
  // International Men's Cricket
  { key: 'india', sport: 'cricket', league: 'cricket-intl', leagueName: 'Intl Cricket', name: "India Men's Cricket", shortName: 'India', abbr: 'IND', logo: 'https://a.espncdn.com/i/teamlogos/cricket/500/6.png', accent: '#3b82f6', cricbuzzSlug: 'india', cricbuzzId: 2, defaultFormat: 'T20I', subreddit: 'IndiaCricket', isCurated: true },
  { key: 'crk-aus', sport: 'cricket', league: 'cricket-intl', leagueName: 'Intl Cricket', name: 'Australia Cricket', shortName: 'Australia', abbr: 'AUS', logo: 'https://a.espncdn.com/i/teamlogos/cricket/500/2.png', accent: '#facc15', cricbuzzSlug: 'australia', cricbuzzId: 4, defaultFormat: 'TEST', subreddit: 'CricketAus', isCurated: false },
  { key: 'crk-eng', sport: 'cricket', league: 'cricket-intl', leagueName: 'Intl Cricket', name: 'England Cricket', shortName: 'England', abbr: 'ENG', logo: 'https://a.espncdn.com/i/teamlogos/cricket/500/1.png', accent: '#60a5fa', cricbuzzSlug: 'england', cricbuzzId: 9, defaultFormat: 'TEST', subreddit: 'EnglandCricket', isCurated: false },
  { key: 'crk-sa', sport: 'cricket', league: 'cricket-intl', leagueName: 'Intl Cricket', name: 'South Africa Cricket', shortName: 'South Africa', abbr: 'SA', logo: 'https://a.espncdn.com/i/teamlogos/cricket/500/3.png', accent: '#34d399', cricbuzzSlug: 'south-africa', cricbuzzId: 11, defaultFormat: 'TEST', subreddit: 'Cricket', isCurated: false },
  { key: 'crk-nz', sport: 'cricket', league: 'cricket-intl', leagueName: 'Intl Cricket', name: 'New Zealand Cricket', shortName: 'New Zealand', abbr: 'NZ', logo: 'https://a.espncdn.com/i/teamlogos/cricket/500/5.png', accent: '#cbd5e1', cricbuzzSlug: 'new-zealand', cricbuzzId: 13, defaultFormat: 'ODI', subreddit: 'Cricket', isCurated: false },
  { key: 'crk-pak', sport: 'cricket', league: 'cricket-intl', leagueName: 'Intl Cricket', name: 'Pakistan Cricket', shortName: 'Pakistan', abbr: 'PAK', logo: 'https://a.espncdn.com/i/teamlogos/cricket/500/7.png', accent: '#22c55e', cricbuzzSlug: 'pakistan', cricbuzzId: 3, defaultFormat: 'T20I', subreddit: 'PakCricket', isCurated: false },
  { key: 'crk-sl', sport: 'cricket', league: 'cricket-intl', leagueName: 'Intl Cricket', name: 'Sri Lanka Cricket', shortName: 'Sri Lanka', abbr: 'SL', logo: 'https://a.espncdn.com/i/teamlogos/cricket/500/8.png', accent: '#38bdf8', cricbuzzSlug: 'sri-lanka', cricbuzzId: 5, defaultFormat: 'T20I', subreddit: 'Cricket', isCurated: false },
  { key: 'crk-wi', sport: 'cricket', league: 'cricket-intl', leagueName: 'Intl Cricket', name: 'West Indies Cricket', shortName: 'West Indies', abbr: 'WI', logo: 'https://a.espncdn.com/i/teamlogos/cricket/500/4.png', accent: '#f43f5e', cricbuzzSlug: 'west-indies', cricbuzzId: 10, defaultFormat: 'T20I', subreddit: 'Cricket', isCurated: false },
  { key: 'crk-afg', sport: 'cricket', league: 'cricket-intl', leagueName: 'Intl Cricket', name: 'Afghanistan Cricket', shortName: 'Afghanistan', abbr: 'AFG', logo: 'https://a.espncdn.com/i/teamlogos/cricket/500/40.png', accent: '#3b82f6', cricbuzzSlug: 'afghanistan', cricbuzzId: 96, defaultFormat: 'T20I', subreddit: 'Cricket', isCurated: false },
  // IPL Franchises
  { key: 'srh', sport: 'cricket', league: 'ipl', leagueName: 'TATA IPL', name: 'Sunrisers Hyderabad', shortName: 'Sunrisers', abbr: 'SRH', logo: '/srh-logo.svg', accent: '#f97316', cricbuzzSlug: 'sunrisers-hyderabad', cricbuzzId: 255, defaultFormat: 'IPL', subreddit: 'SunrisersHyderabad', isCurated: true },
  { key: 'ipl-csk', sport: 'cricket', league: 'ipl', leagueName: 'TATA IPL', name: 'Chennai Super Kings', shortName: 'CSK', abbr: 'CSK', logo: '', accent: '#facc15', cricbuzzSlug: 'chennai-super-kings', cricbuzzId: 58, defaultFormat: 'IPL', subreddit: 'csk', isCurated: false },
  { key: 'ipl-mi', sport: 'cricket', league: 'ipl', leagueName: 'TATA IPL', name: 'Mumbai Indians', shortName: 'MI', abbr: 'MI', logo: '', accent: '#3b82f6', cricbuzzSlug: 'mumbai-indians', cricbuzzId: 62, defaultFormat: 'IPL', subreddit: 'MumbaiIndians', isCurated: false },
  { key: 'ipl-rcb', sport: 'cricket', league: 'ipl', leagueName: 'TATA IPL', name: 'Royal Challengers Bengaluru', shortName: 'RCB', abbr: 'RCB', logo: '', accent: '#ef4444', cricbuzzSlug: 'royal-challengers-bengaluru', cricbuzzId: 59, defaultFormat: 'IPL', subreddit: 'RCB', isCurated: false },
  { key: 'ipl-kkr', sport: 'cricket', league: 'ipl', leagueName: 'TATA IPL', name: 'Kolkata Knight Riders', shortName: 'KKR', abbr: 'KKR', logo: '', accent: '#a855f7', cricbuzzSlug: 'kolkata-knight-riders', cricbuzzId: 63, defaultFormat: 'IPL', subreddit: 'KolkataKnightRiders', isCurated: false },
  { key: 'ipl-rr', sport: 'cricket', league: 'ipl', leagueName: 'TATA IPL', name: 'Rajasthan Royals', shortName: 'RR', abbr: 'RR', logo: '', accent: '#ec4899', cricbuzzSlug: 'rajasthan-royals', cricbuzzId: 64, defaultFormat: 'IPL', subreddit: 'RajasthanRoyals', isCurated: false },
  { key: 'ipl-dc', sport: 'cricket', league: 'ipl', leagueName: 'TATA IPL', name: 'Delhi Capitals', shortName: 'DC', abbr: 'DC', logo: '', accent: '#38bdf8', cricbuzzSlug: 'delhi-capitals', cricbuzzId: 61, defaultFormat: 'IPL', subreddit: 'delhicapitals', isCurated: false },
  { key: 'ipl-pbks', sport: 'cricket', league: 'ipl', leagueName: 'TATA IPL', name: 'Punjab Kings', shortName: 'PBKS', abbr: 'PBKS', logo: '', accent: '#f87171', cricbuzzSlug: 'punjab-kings', cricbuzzId: 65, defaultFormat: 'IPL', subreddit: 'PunjabKings', isCurated: false },
  { key: 'ipl-gt', sport: 'cricket', league: 'ipl', leagueName: 'TATA IPL', name: 'Gujarat Titans', shortName: 'GT', abbr: 'GT', logo: '', accent: '#38bdf8', cricbuzzSlug: 'gujarat-titans', cricbuzzId: 971, defaultFormat: 'IPL', subreddit: 'Gujarat_Titans', isCurated: false },
  { key: 'ipl-lsg', sport: 'cricket', league: 'ipl', leagueName: 'TATA IPL', name: 'Lucknow Super Giants', shortName: 'LSG', abbr: 'LSG', logo: '', accent: '#22d3ee', cricbuzzSlug: 'lucknow-super-giants', cricbuzzId: 966, defaultFormat: 'IPL', subreddit: 'LucknowSuperGiants', isCurated: false }
];

// Popular subreddit overrides so community buzz lands on the exact team subreddit
const SUBREDDIT_MAP = {
  // NBA
  'nba-1': 'AtlantaHawks', 'nba-2': 'bostonceltics', 'nba-3': 'NOLAPelicans', 'nba-4': 'chicagobulls',
  'nba-5': 'clevelandcavs', 'nba-6': 'Mavericks', 'nba-7': 'denvernuggets', 'pistons': 'DetroitPistons',
  'warriors': 'warriors', 'nba-10': 'rockets', 'nba-11': 'pacers', 'nba-12': 'LAClippers',
  'nba-13': 'lakers', 'nba-14': 'heat', 'nba-15': 'MkeBucks', 'nba-16': 'timberwolves',
  'nba-17': 'GoNets', 'nba-18': 'NYKnicks', 'nba-19': 'OrlandoMagic', 'nba-20': 'sixers',
  'nba-21': 'suns', 'nba-22': 'ripcity', 'nba-23': 'kings', 'nba-24': 'NBASpurs',
  'nba-25': 'Thunder', 'nba-26': 'UtahJazz', 'nba-27': 'washingtonwizards', 'nba-28': 'torontoraptors',
  'nba-29': 'memphisgrizzlies', 'nba-30': 'CharlotteHornets',
  // NFL
  'nfl-1': 'falcons', 'nfl-2': 'buffalobills', 'nfl-3': 'CHIBears', 'nfl-4': 'bengals',
  'nfl-5': 'Browns', 'nfl-6': 'cowboys', 'nfl-7': 'DenverBroncos', 'lions': 'detroitlions',
  'nfl-9': 'GreenBayPackers', 'nfl-10': 'Tennesseetitans', 'nfl-11': 'Colts', 'nfl-12': 'KansasCityChiefs',
  'nfl-13': 'raiders', 'nfl-14': 'LosAngelesRams', 'nfl-15': 'miamidolphins', 'nfl-16': 'minnesotavikings',
  'nfl-17': 'Patriots', 'nfl-18': 'Saints', 'nfl-19': 'NYGiants', 'nfl-20': 'nyjets',
  'nfl-21': 'eagles', 'nfl-22': 'AZCardinals', 'nfl-23': 'steelers', 'nfl-24': 'Chargers',
  'niners': '49ers', 'nfl-26': 'Seahawks', 'nfl-27': 'buccaneers', 'nfl-28': 'Commanders',
  'nfl-29': 'panthers', 'nfl-30': 'Jaguars', 'nfl-33': 'ravens', 'nfl-34': 'Texans',
  // Popular European & MLS Soccer
  'eng1-359': 'Gunners', 'eng1-364': 'LiverpoolFC', 'eng1-382': 'MCFC', 'eng1-363': 'chelseafc',
  'eng1-367': 'coys', 'eng1-361': 'NUFC', 'eng1-362': 'avfc', 'manutd': 'reddevils',
  'esp1-86': 'realmadrid', 'esp1-83': 'Barca', 'esp1-1068': 'atletico', 'esp1-243': 'SevillaFC',
  'ita1-103': 'ACMilan', 'ita1-110': 'FCInterMilan', 'ita1-111': 'Juve', 'ita1-114': 'sscnapoli', 'ita1-104': 'ASRoma',
  'ger1-132': 'fcbayern', 'ger1-124': 'borussiadortmund', 'ger1-131': 'Bayer04',
  'fra1-160': 'psg', 'usa1-20232': 'InterMiami'
};

// Western Conference NBA team IDs & AFC NFL team IDs (for default standings tab highlight)
const NBA_WEST_IDS = new Set(['3', '6', '7', '9', '10', '12', '13', '16', '21', '22', '23', '24', '25', '26', '29']);
const NFL_AFC_IDS = new Set(['2', '4', '5', '7', '10', '11', '12', '13', '15', '17', '20', '23', '24', '30', '33', '34']);

function safeNum(v, fb = 0) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : fb;
  if (v === null || v === undefined || v === '') return fb;
  const n = Number(String(v).replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : fb;
}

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

function normalizeAccentHex(rawHex, fallback = '#38bdf8') {
  const clean = String(rawHex || '').replace(/^#/, '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return fallback;
  let r = parseInt(clean.slice(0, 2), 16);
  let g = parseInt(clean.slice(2, 4), 16);
  let b = parseInt(clean.slice(4, 6), 16);
  // Ensure readable brightness on #090a0d dark surface
  const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  if (luma < 95) {
    const boost = luma < 25 ? 0.55 : 0.42;
    r = Math.min(255, Math.round(r + (255 - r) * boost));
    g = Math.min(255, Math.round(g + (255 - g) * boost));
    b = Math.min(255, Math.round(b + (255 - b) * boost));
  }
  return `#${[r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('')}`;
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

// ================= 1. LIVE MULTI-LEAGUE CATALOG =================
let catalogCache = null;
let catalogCachedAt = 0;
let catalogInflight = null;

async function buildCatalog() {
  const leaguePayloads = await Promise.all(
    ESPN_LEAGUES.map(async (lg) => {
      try {
        const data = await fetchJson(`https://site.api.espn.com/apis/site/v2/sports/${lg.apiPath}/teams?limit=100`, 8000);
        const teams = data?.sports?.[0]?.leagues?.[0]?.teams || [];
        return teams.map((entry) => {
          const t = entry.team || entry;
          const espnId = String(t.id || '');
          if (!espnId) return null;
          const curatedKey = CURATED_ID_MAP[`${lg.id}:${espnId}`] || null;
          const key = curatedKey || `${lg.keyPrefix}-${espnId}`;
          const color = normalizeAccentHex(t.color || t.alternateColor, lg.sport === 'soccer' ? '#ef4444' : '#38bdf8');
          const shortName = t.shortDisplayName || t.nickname || t.displayName || '';
          const conf = lg.sport === 'nba'
            ? (NBA_WEST_IDS.has(espnId) ? 'west' : 'east')
            : (lg.sport === 'nfl' ? (NFL_AFC_IDS.has(espnId) ? 'afc' : 'nfc') : null);
          return {
            key,
            sport: lg.sport,
            league: lg.id,
            leagueName: lg.name,
            espnId,
            name: t.displayName || shortName,
            shortName,
            abbr: t.abbreviation || shortName.slice(0, 3).toUpperCase(),
            logo: t.logos?.[0]?.href || '',
            accent: curatedKey === 'pistons' ? '#00c4d4' : curatedKey === 'warriors' ? '#fdb927' : curatedKey === 'lions' ? '#1898e0' : curatedKey === 'niners' ? '#d4af37' : curatedKey === 'manutd' ? '#ef4444' : color,
            conference: conf,
            subreddit: SUBREDDIT_MAP[key] || (lg.sport === 'nba' ? 'nba' : lg.sport === 'nfl' ? 'nfl' : 'soccer'),
            ucl: Boolean(lg.ucl),
            cup: lg.cup || null,
            cupLabel: lg.cupLabel || null,
            isCurated: Boolean(curatedKey)
          };
        }).filter(Boolean);
      } catch (err) {
        console.warn(`[Catalog] Failed loading ${lg.id}:`, err.message);
        return [];
      }
    })
  );

  const allTeams = [...leaguePayloads.flat(), ...CRICKET_CATALOG_TEAMS];
  const byKey = new Map();
  for (const t of allTeams) byKey.set(t.key, t);

  const leagues = [
    ...ESPN_LEAGUES.map((l) => ({ id: l.id, name: l.name, sport: l.sport })),
    { id: 'cricket-intl', name: 'Intl Cricket', sport: 'cricket' },
    { id: 'ipl', name: 'TATA IPL', sport: 'cricket' }
  ];

  return {
    leagues,
    teams: allTeams,
    byKey,
    defaultTeams: DEFAULT_TEAM_KEYS,
    updatedAt: new Date().toISOString()
  };
}

async function getCatalog(force = false) {
  if (!force && catalogCache && (Date.now() - catalogCachedAt) < 12 * 3600 * 1000) {
    return catalogCache;
  }
  if (catalogInflight) return catalogInflight;
  catalogInflight = buildCatalog()
    .then((res) => {
      if (res.teams.length >= 20) {
        catalogCache = res;
        catalogCachedAt = Date.now();
      }
      return res;
    })
    .finally(() => { catalogInflight = null; });
  return catalogInflight;
}

async function resolveTeam(key) {
  const cat = await getCatalog();
  return cat.byKey.get(String(key || '').trim()) || null;
}

// ================= 2. GENERIC SOCCER ENGINE (EPL, LA LIGA, SERIE A, BUNDESLIGA, LIGUE 1, MLS) =================
async function fetchGenericSoccerOverview(team) {
  const leagues = [{ slug: team.league, label: team.leagueName }];
  if (team.ucl) leagues.push({ slug: 'uefa.champions', label: 'Champions League' });
  if (team.cup) leagues.push({ slug: team.cup, label: team.cupLabel || 'Domestic Cup' });

  const schedFetches = [];
  for (const l of leagues) {
    schedFetches.push(fetchJson(`https://site.api.espn.com/apis/site/v2/sports/soccer/${l.slug}/teams/${team.espnId}/schedule`).then((d) => ({ l, d })).catch(() => ({ l, d: null })));
    schedFetches.push(fetchJson(`https://site.api.espn.com/apis/site/v2/sports/soccer/${l.slug}/teams/${team.espnId}/schedule?fixture=true`).then((d) => ({ l, d })).catch(() => ({ l, d: null })));
  }

  const [teamData, standData, newsData, ...schedRes] = await Promise.all([
    fetchJson(`https://site.api.espn.com/apis/site/v2/sports/soccer/${team.league}/teams/${team.espnId}`).catch(() => null),
    fetchJson(`https://site.api.espn.com/apis/v2/sports/soccer/${team.league}/standings`).catch(() => null),
    fetchGenericTeamNews(team).catch(() => ({ articles: [] })),
    ...schedFetches
  ]);

  const t = teamData?.team || {};
  const byId = new Map();
  for (const { l, d: data } of schedRes) {
    for (const ev of data?.events || []) {
      if (byId.has(ev.id)) continue;
      const comp = ev.competitions?.[0];
      if (!comp) continue;
      const mySide = comp.competitors?.find((c) => String(c.team?.id) === String(team.espnId));
      const opp = comp.competitors?.find((c) => c !== mySide);
      if (!mySide || !opp) continue;

      const state = comp.status?.type?.state || ev.status?.type?.state || 'pre';
      const completed = Boolean(comp.status?.type?.completed || ev.status?.type?.completed);
      const myScore = typeof mySide.score === 'object' ? mySide.score?.displayValue : mySide.score;
      const oppScore = typeof opp.score === 'object' ? opp.score?.displayValue : opp.score;
      const uNum = safeNum(myScore, -1);
      const oNum = safeNum(oppScore, -1);
      const outcome = completed ? (uNum > oNum ? 'W' : uNum < oNum ? 'L' : 'D') : null;

      byId.set(ev.id, {
        id: ev.id,
        leagueSlug: l.slug,
        competition: ev.league?.shortName || l.label,
        date: ev.date,
        isHome: mySide.homeAway === 'home',
        state,
        completed,
        statusDetail: comp.status?.type?.shortDetail || '',
        venue: comp.venue?.fullName || '',
        broadcasts: [
          ...(comp.broadcasts || []).flatMap((b) => b.names || []),
          ...(comp.geoBroadcasts || []).map((b) => b.media?.shortName || b.media?.name)
        ].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).slice(0, 2),
        utdScore: myScore !== undefined && myScore !== null ? String(myScore) : '',
        oppScore: oppScore !== undefined && oppScore !== null ? String(oppScore) : '',
        outcome,
        resultText: completed ? `${outcome} ${myScore}-${oppScore}` : '',
        opponent: {
          id: opp.team?.id || '',
          abbr: opp.team?.abbreviation || '',
          name: opp.team?.displayName || '',
          shortName: opp.team?.shortDisplayName || '',
          logo: opp.team?.logos?.[0]?.href || opp.team?.logo || ''
        }
      });
    }
  }

  const all = Array.from(byId.values()).sort((a, b) => new Date(a.date) - new Date(b.date));
  const completed = all.filter((g) => g.completed);
  const live = all.filter((g) => g.state === 'in');
  const upcoming = all.filter((g) => !g.completed && g.state !== 'in');
  const form5 = completed.slice(-5).map((g) => g.outcome).join('-') || '—';

  // Parse standings table (handles both single-table European leagues and 2-conference MLS)
  let rawEntries = standData?.children?.[0]?.standings?.entries || [];
  if (standData?.children?.length > 1) {
    const foundChild = standData.children.find((ch) =>
      (ch.standings?.entries || []).some((e) => String(e.team?.id) === String(team.espnId))
    );
    if (foundChild) rawEntries = foundChild.standings?.entries || rawEntries;
  }

  const table = rawEntries.map((e) => {
    const m = {};
    for (const st of e.stats || []) { m[st.name] = st.displayValue ?? st.value; m[`n_${st.name}`] = st.value; }
    const isTarget = String(e.team?.id) === String(team.espnId);
    return {
      teamId: String(e.team?.id || ''),
      abbr: e.team?.abbreviation || '',
      name: e.team?.displayName || '',
      shortName: e.team?.shortDisplayName || '',
      logo: e.team?.logos?.[0]?.href || '',
      isManUtd: isTarget,
      isTeam: isTarget,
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

  const standing = table.find((x) => x.isTeam) || null;

  return {
    team: {
      id: team.espnId,
      name: t.displayName || team.name,
      shortName: team.shortName,
      leagueName: team.leagueName,
      leagueSlug: team.league,
      logo: t.logos?.[0]?.href || team.logo,
      record: standing ? `${standing.w}-${standing.d}-${standing.l}` : (t.record?.items?.[0]?.summary || team.leagueName),
      standingSummary: standing ? `#${standing.rank} ${team.leagueName} · ${standing.pts} pts` : (t.standingSummary || team.leagueName)
    },
    schedule: {
      liveGame: live[0] || null,
      nextGame: upcoming[0] || null,
      lastGame: completed[completed.length - 1] || null,
      recentGames: completed.slice(-12).reverse(),
      upcomingGames: upcoming.slice(0, 14),
      form5
    },
    standings: {
      leagueName: team.leagueName,
      table,
      manUtdStanding: standing,
      teamStanding: standing
    },
    topNews: (newsData?.articles || []).slice(0, 8),
    updatedAt: new Date().toISOString()
  };
}

async function fetchGenericSoccerRoster(team) {
  const data = await fetchJson(`https://site.api.espn.com/apis/site/v2/sports/soccer/${team.league}/teams/${team.espnId}/roster`).catch(() => null);
  const athletes = data?.athletes || [];
  const players = athletes.map((a) => {
    const stMap = {};
    for (const cat of a.statistics?.splits?.categories || []) {
      for (const s of cat.stats || []) stMap[s.name] = s.value;
    }
    const apps = safeNum(stMap.appearances, 0);
    const goals = safeNum(stMap.totalGoals, 0);
    const assists = safeNum(stMap.goalAssists, 0);
    const shots = safeNum(stMap.totalShots, 0);
    const sot = safeNum(stMap.shotsOnTarget, 0);
    const mins = safeNum(stMap.minutes, apps * 72);
    const ga = goals + assists;
    const per90 = mins >= 90 ? (90 / mins) : 0;
    return {
      id: String(a.id),
      name: a.displayName || '',
      jersey: a.jersey || '',
      position: a.position?.abbreviation || a.position?.name || '',
      headshot: a.headshot?.href || team.logo || '',
      stats: {
        apps, goals, assists, ga, shots,
        shotAcc: shots > 0 ? Number(((sot / shots) * 100).toFixed(1)) : 0,
        ga90: per90 > 0 ? Number((ga * per90).toFixed(2)) : 0
      }
    };
  }).sort((a, b) => b.stats.ga - a.stats.ga || b.stats.apps - a.stats.apps);

  const injuryUpdates = await fetchRssItems(
    `https://news.google.com/rss/search?q=%22${encodeURIComponent(team.name)}%22+(injury+OR+injured+OR+doubt+OR+suspended+OR+lineup)+when:7d&hl=en-US&gl=US&ceid=US:en`,
    'Team News',
    'injury'
  );

  return { players, injuryUpdates: injuryUpdates.slice(0, 6), updatedAt: new Date().toISOString() };
}

// ================= 3. GENERIC NEWS, VIDEOS, PODCASTS, MARKETS & SOCIALS =================
async function fetchRssItems(url, sourceName, tier = 'beat') {
  try {
    const xml = await fetchText(url, 8000);
    const doc = xmlParser.parse(xml);
    const ch = doc?.rss?.channel;
    if (!ch) return [];
    return asArray(ch.item).map((item) => {
      let title = stripHtml(textVal(item.title));
      const dash = title.lastIndexOf(' - ');
      if (dash > 24 && title.length - dash < 44) title = title.slice(0, dash).trim();
      return {
        title,
        link: textVal(item.link),
        pubDate: parseDateSafe(item.pubDate),
        description: stripHtml(textVal(item.description || item['content:encoded'])).slice(0, 260),
        source: stripHtml(textVal(item.source)) || sourceName,
        tier
      };
    }).filter((x) => x.title && x.link);
  } catch {
    return [];
  }
}

async function fetchGenericTeamNews(team) {
  const tasks = [];
  if (team.sport !== 'cricket' && team.espnId) {
    const apiPath = team.sport === 'nba' ? 'basketball/nba' : team.sport === 'nfl' ? 'football/nfl' : `soccer/${team.league}`;
    tasks.push(
      fetchJson(`https://site.api.espn.com/apis/site/v2/sports/${apiPath}/news?team=${team.espnId}&limit=16`, 7500)
        .then((d) => (d.articles || []).map((a) => ({
          title: a.headline || '',
          link: a.links?.web?.href || '',
          pubDate: parseDateSafe(a.published),
          description: a.description || '',
          source: 'ESPN',
          tier: 'national'
        })))
        .catch(() => [])
    );
  }
  const q = encodeURIComponent(`"${team.name}" ${team.leagueName}`);
  tasks.push(fetchRssItems(`https://news.google.com/rss/search?q=${q}+when:10d&hl=en-US&gl=US&ceid=US:en`, `${team.leagueName} Wire`, 'beat'));

  const all = (await Promise.all(tasks)).flat();
  const seen = new Set();
  const articles = [];
  for (const a of all) {
    const k = a.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 50);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    articles.push(a);
  }
  articles.sort((a, b) => new Date(b.pubDate) - new Date(a.pubDate));
  return { articles: articles.slice(0, 30), reporters: [], updatedAt: new Date().toISOString() };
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

function parseDurationMinutes(dur) {
  if (!dur) return 0;
  const parts = String(dur).trim().split(':').map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  return parts.length === 3 ? parts[0] * 60 + parts[1] : parts.length === 2 ? parts[0] : 0;
}

async function fetchGenericTeamVideos(team) {
  if (team.sport === 'cricket') {
    const kws = [team.shortName.toLowerCase(), team.name.toLowerCase(), team.abbr.toLowerCase()];
    const iplSlug = team.league === 'ipl'
      ? String(team.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
      : '';
    const tasks = [searchYouTubeCricket(`${team.name} highlights`, [], kws, 20)];
    if (iplSlug) {
      tasks.unshift(
        fetchStaylivePortalVideos(`https://www.iplt20.com/teams/${iplSlug}/videos`, 'https://www.iplt20.com', 'IPLT20.com', {
          maxItems: 10,
          sourceBadge: 'IPLT20.COM'
        }),
        fetchStaylivePortalVideos('https://www.iplt20.com/videos/highlights', 'https://www.iplt20.com', 'IPLT20.com', {
          keywords: kws,
          maxItems: 6,
          sourceBadge: 'IPLT20.COM'
        })
      );
    }
    const vids = curateTeamVideos((await Promise.all(tasks)).flat(), { maxItems: 24 });
    return { videos: vids, playerFilters: [], updatedAt: new Date().toISOString() };
  }
  const query = `${team.name} highlights ${team.leagueName}`;
  try {
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&sp=EgIIBA%253D%253D`;
    const html = await fetchText(url, 8500);
    const marker = 'var ytInitialData = ';
    const startIdx = html.indexOf(marker);
    if (startIdx < 0) return { videos: [], playerFilters: [], updatedAt: new Date().toISOString() };
    const sub = html.slice(startIdx + marker.length);
    const endIdx = sub.indexOf(';</script>');
    if (endIdx < 0) return { videos: [], playerFilters: [], updatedAt: new Date().toISOString() };
    const data = JSON.parse(sub.slice(0, endIdx));
    const sections = data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];
    const videos = [];
    const seen = new Set();
    const kws = [team.shortName.toLowerCase(), team.name.toLowerCase(), team.abbr.toLowerCase()].filter((x) => x.length >= 2);
    for (const sec of sections) {
      for (const item of sec?.itemSectionRenderer?.contents || []) {
        const vr = item.videoRenderer;
        if (!vr?.videoId || seen.has(vr.videoId)) continue;
        const title = vr.title?.runs?.map((r) => r.text).join('') || '';
        const channel = vr.ownerText?.runs?.[0]?.text || 'YouTube';
        const duration = vr.lengthText?.simpleText || '';
        const lower = `${title} ${channel}`.toLowerCase();
        if (!title || !kws.some((k) => lower.includes(k))) continue;
        if (parseDurationMinutes(duration) >= 25 && !lower.includes('podcast') && !lower.includes('breakdown')) continue;
        seen.add(vr.videoId);
        const category = (lower.includes('podcast') || lower.includes('postgame') || lower.includes('breakdown') || lower.includes('reaction')) ? 'analysis' : 'match';
        videos.push({
          videoId: vr.videoId,
          title,
          channel,
          publishedAt: estimateDateFromRelative(vr.publishedTimeText?.simpleText || ''),
          publishedLabel: vr.publishedTimeText?.simpleText || '',
          duration,
          views: vr.shortViewCountText?.simpleText || '',
          thumbnail: `https://i.ytimg.com/vi/${vr.videoId}/hqdefault.jpg`,
          url: `https://www.youtube.com/watch?v=${vr.videoId}`,
          category,
          players: []
        });
        if (videos.length >= 28) break;
      }
      if (videos.length >= 28) break;
    }
    return { videos: curateTeamVideos(videos, { maxItems: 20 }), playerFilters: [], updatedAt: new Date().toISOString() };
  } catch {
    return { videos: [], playerFilters: [], updatedAt: new Date().toISOString() };
  }
}

async function fetchGenericTeamPodcasts(team) {
  if (team.sport === 'cricket') {
    const kws = [team.shortName.toLowerCase(), team.name.toLowerCase(), team.abbr.toLowerCase()];
    return fetchCricketPodcastsFor(kws);
  }
  try {
    const term = encodeURIComponent(`${team.name} podcast`);
    const res = await fetch(`https://itunes.apple.com/search?media=podcast&limit=4&term=${term}`, {
      headers: { 'User-Agent': UA },
      signal: AbortSignal.timeout(7000)
    });
    if (!res.ok) return { shows: [], teamEpisodes: [], pistonsEpisodes: [], nationalMentions: [], updatedAt: new Date().toISOString() };
    const data = await res.json();
    const shows = (data.results || []).filter((r) => r.feedUrl).slice(0, 3);
    const episodes = [];
    await Promise.all(shows.map(async (sh) => {
      try {
        const xml = await fetchText(sh.feedUrl, 7500);
        const doc = xmlParser.parse(xml);
        const items = asArray(doc?.rss?.channel?.item).slice(0, 5);
        for (const item of items) {
          const title = stripHtml(textVal(item.title));
          if (!title) continue;
          episodes.push({
            showName: sh.collectionName || `${team.shortName} Podcast`,
            hosts: sh.artistName || '',
            type: 'team',
            title,
            description: stripHtml(textVal(item.description || item['itunes:summary'])).slice(0, 260),
            audioUrl: item.enclosure?.['@_url'] || '',
            link: textVal(item.link) || sh.collectionViewUrl || '',
            pubDate: parseDateSafe(item.pubDate),
            duration: String(item['itunes:duration'] || ''),
            artwork: item['itunes:image']?.['@_href'] || sh.artworkUrl600 || sh.artworkUrl100 || '',
            segments: [],
            matchedTerms: []
          });
        }
      } catch { /* ignore show failure */ }
    }));
    episodes.sort((a, b) => new Date(b.pubDate) - new Date(a.pubDate));
    return {
      shows: shows.map((s) => ({ name: s.collectionName, hosts: s.artistName, type: 'team', artwork: s.artworkUrl600 || s.artworkUrl100, appleUrl: s.collectionViewUrl })),
      teamEpisodes: episodes.slice(0, 16),
      pistonsEpisodes: episodes.slice(0, 16),
      nationalMentions: [],
      updatedAt: new Date().toISOString()
    };
  } catch {
    return { shows: [], teamEpisodes: [], pistonsEpisodes: [], nationalMentions: [], updatedAt: new Date().toISOString() };
  }
}

async function fetchGenericTeamSocials(team) {
  const sub = team.subreddit || (team.sport === 'nba' ? 'nba' : team.sport === 'nfl' ? 'nfl' : team.sport === 'cricket' ? 'Cricket' : 'soccer');
  const wireSites = team.sport === 'cricket'
    ? '(site:espncricinfo.com OR site:cricbuzz.com OR site:wisden.com)'
    : team.sport === 'soccer'
      ? '(site:nytimes.com/athletic OR site:espn.com OR site:bbc.com OR site:skysports.com OR site:goal.com OR site:marca.com)'
      : '(site:nytimes.com/athletic OR site:espn.com OR site:cbssports.com OR site:si.com OR site:nbcsports.com)';

  const [redditRaw, rumors, outletWire] = await Promise.all([
    fetchRedditSub(sub).catch(() => []),
    fetchRssItems(
      `https://news.google.com/rss/search?q=%22${encodeURIComponent(team.name)}%22+(trade+OR+transfer+OR+rumor+OR+signing+OR+injury)+when:14d&hl=en-US&gl=US&ceid=US:en`,
      'Wire & Rumors',
      'rumor'
    ),
    fetchRssItems(
      `https://news.google.com/rss/search?q=%22${encodeURIComponent(team.name)}%22+${encodeURIComponent(wireSites)}+when:7d&hl=en-US&gl=US&ceid=US:en`,
      'Beat Wire',
      'beat'
    )
  ]);

  // Extract [Reporter] X reposts from Reddit + verified sports outlet beat wire
  const beatWire = [];
  const seenText = new Set();
  const repRe = /^\[([A-Za-z][A-Za-z0-9 .'\-/@]{1,34})\]\s*(.+)$/;
  const skipTags = new Set(['highlight', 'highlights', 'post game thread', 'game thread', 'oc', 'discussion', 'meme', 'video', 'image', 'photo', 'poll']);
  for (const p of redditRaw) {
    const m = String(p.title || '').match(repRe);
    if (!m || skipTags.has(m[1].toLowerCase()) || m[2].length < 18) continue;
    const key = m[2].toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 48);
    if (seenText.has(key)) continue;
    seenText.add(key);
    const isX = /^https?:\/\/(x\.com|twitter\.com|bsky\.app)\//i.test(p.externalUrl || '');
    beatWire.push({
      id: `rx_${p.id}`,
      authorName: m[1].trim(),
      handle: isX ? 'X Post' : 'Reporter Quote',
      outlet: isX ? 'X · via Reddit' : `r/${sub}`,
      avatar: '',
      text: m[2].trim(),
      createdAt: p.createdAt || '',
      likes: p.score || 0,
      reposts: 0,
      replies: p.comments || 0,
      platform: isX ? 'X' : 'Wire',
      url: isX ? p.externalUrl : p.url
    });
  }

  for (const a of outletWire.slice(0, 14)) {
    const key = a.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 48);
    if (!key || seenText.has(key)) continue;
    seenText.add(key);
    beatWire.push({
      id: `bw_${key.slice(0, 16)}`,
      authorName: a.source || 'Beat Wire',
      handle: `${team.leagueName} Beat`,
      outlet: a.source || 'Sports Desk',
      avatar: '',
      text: a.title,
      createdAt: a.pubDate || '',
      likes: 0,
      reposts: 0,
      replies: 0,
      platform: 'Wire',
      url: a.link
    });
  }

  beatWire.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

  return {
    reddit: redditRaw,
    beatWire: beatWire.slice(0, 20),
    tradeRumors: rumors.slice(0, 16),
    beatDirectory: [],
    updatedAt: new Date().toISOString()
  };
}

async function fetchGenericTeamMarkets(team, scheduleData) {
  if (team.sport === 'cricket') {
    return fetchCricketPolymarket(team.key.replace(/[^a-z0-9]/g, ''), [team.shortName.toLowerCase(), team.name.toLowerCase()]);
  }
  const tagSlug = team.sport === 'nba' ? 'nba' : team.sport === 'nfl' ? 'nfl' : 'soccer';
  const matchTerms = [team.name.toLowerCase(), team.shortName.toLowerCase()].filter((x) => x.length >= 3);

  // Polymarket futures/games matching team name
  const polyMarkets = [];
  try {
    const res = await fetch(`https://gamma-api.polymarket.com/events?active=true&closed=false&limit=60&tag_slug=${tagSlug}`, {
      headers: { 'User-Agent': UA, Accept: 'application/json' },
      signal: AbortSignal.timeout(5500)
    });
    if (res.ok) {
      const items = await res.json();
      const seen = new Set();
      for (const item of Array.isArray(items) ? items : []) {
        const subMarkets = Array.isArray(item.markets) ? item.markets : [item];
        for (const m of subMarkets) {
          const text = `${item.title || ''} ${m.question || ''} ${m.groupItemTitle || ''}`.toLowerCase();
          if (!matchTerms.some((t) => text.includes(t))) continue;
          const id = String(m.id || m.conditionId || m.question);
          if (seen.has(id)) continue;
          seen.add(id);
          let outcomes = [], prices = [];
          try {
            outcomes = typeof m.outcomes === 'string' ? JSON.parse(m.outcomes) : (m.outcomes || []);
            prices = typeof m.outcomePrices === 'string' ? JSON.parse(m.outcomePrices) : (m.outcomePrices || []);
          } catch { continue; }
          const tIdx = outcomes.findIndex((o) => matchTerms.some((t) => String(o).toLowerCase().includes(t)));
          const yesIdx = outcomes.findIndex((o) => String(o).toLowerCase() === 'yes');
          const idx = tIdx >= 0 ? tIdx : (yesIdx >= 0 ? yesIdx : 0);
          const prob = prices[idx] !== undefined ? Number(prices[idx]) * 100 : null;
          if (prob === null || !Number.isFinite(prob) || prob < 0.2 || prob > 99.8) continue;
          const oneDayChange = typeof m.oneDayPriceChange === 'number' ? m.oneDayPriceChange * 100 : null;
          polyMarkets.push({
            marketId: `${team.key.replace(/[^a-z0-9]/g, '_')}_poly_${id}`,
            title: m.question || item.title,
            category: text.includes(' vs ') ? 'game' : 'futures',
            latestProb: Number(prob.toFixed(1)),
            change24h: oneDayChange,
            oneDayAgoProb: oneDayChange !== null ? Math.max(0.1, Math.min(99.9, prob - oneDayChange)) : null,
            volume: Number(m.volumeNum || m.volume || item.volume || 0),
            url: item.slug ? `https://polymarket.com/event/${item.slug}` : `https://polymarket.com/sports/${tagSlug}`
          });
        }
      }
    }
  } catch { /* ignore */ }

  const futures = await Promise.all(polyMarkets.slice(0, 10).map((pm) => recordFuturesPoint(pm)));

  // ESPN sportsbook odds for upcoming/live NBA or NFL games
  const games = [];
  if (team.sport === 'nba' || team.sport === 'nfl') {
    const cands = [
      ...(scheduleData?.liveGame ? [scheduleData.liveGame] : []),
      ...(scheduleData?.upcomingGames || []).slice(0, 3)
    ];
    const summaries = await Promise.all(
      cands.map((g) => (team.sport === 'nba' ? fetchGameSummary(g.id) : fetchLionsGameSummary(g.id)).catch(() => null))
    );
    for (let i = 0; i < summaries.length; i++) {
      const summary = summaries[i];
      if (!summary) continue;
      const myComp = summary.competitors.find((c) => String(c.id) === String(team.espnId) || c.abbr === team.abbr);
      const oppComp = summary.competitors.find((c) => c !== myComp);
      if (!myComp || !oppComp) continue;
      const isHome = myComp.homeAway === 'home';
      const matchup = isHome ? `${oppComp.abbr} @ ${team.abbr}` : `${team.abbr} @ ${oppComp.abbr}`;
      const primaryBook = summary.pickcenter?.[0] || null;
      if (primaryBook) {
        const rawSpread = primaryBook.spread !== null && primaryBook.spread !== undefined ? Number(primaryBook.spread) : null;
        const spread = Number.isFinite(rawSpread) ? (isHome ? rawSpread : -rawSpread) : null;
        const myMl = isHome ? primaryBook.homeMl : primaryBook.awayMl;
        const oppMl = isHome ? primaryBook.awayMl : primaryBook.homeMl;
        const winProb = americanToImpliedProb(myMl) ?? (isHome ? primaryBook.homeWinPct : primaryBook.awayWinPct) ?? null;
        const rec = await recordOddsPoint({
          gameId: `${team.key}_${summary.id}`,
          matchup,
          gameDate: summary.date,
          opponent: oppComp.name,
          opponentAbbr: oppComp.abbr,
          opponentLogo: oppComp.logo,
          isHome,
          status: summary.state,
          provider: primaryBook.provider || 'Sportsbook'
        }, {
          label: summary.state === 'in' ? 'Live' : 'Current',
          spread,
          total: primaryBook.overUnder ?? null,
          detMl: myMl,
          oppMl,
          detWinProb: winProb !== null ? Number(Number(winProb).toFixed(1)) : null,
          source: primaryBook.provider || 'Sportsbook'
        }, null);
        games.push({ ...rec, allBooks: summary.pickcenter || [] });
      }
    }
  }

  return { games, futures, updatedAt: new Date().toISOString() };
}

// ================= 4. GENERIC CRICKET OVERVIEW =================
async function fetchGenericCricketOverview(team) {
  const [cb, news] = await Promise.all([
    fetchCricbuzzTeamMatches(team.cricbuzzSlug, team.cricbuzzId, team.defaultFormat || 'T20I').catch(() => null),
    fetchGenericTeamNews(team).catch(() => ({ articles: [] }))
  ]);
  const liveMatches = cb?.liveMatches || [];
  const upcomingGames = cb?.upcomingGames || [];
  const recentGames = cb?.recentGames || [];
  return {
    team,
    schedule: {
      liveMatches,
      nextMatch: upcomingGames[0] || null,
      lastMatch: recentGames[0] || null,
      upcomingGames: upcomingGames.slice(0, 12),
      recentGames: recentGames.slice(0, 12),
      updatedAt: new Date().toISOString()
    },
    topNews: (news?.articles || []).slice(0, 8),
    updatedAt: new Date().toISOString()
  };
}

// ================= 5. NBA / NFL CONFIG BUILDER FOR GENERIC TEAMS =================
function toEspnCfg(team) {
  return {
    id: team.espnId,
    abbr: team.abbr,
    name: team.name,
    shortName: team.shortName,
    logo: team.logo,
    fallbackBroadcast: team.sport === 'nba' ? 'NBA League Pass' : 'FOX / CBS',
    radio: `${team.shortName} Radio`,
    keyword: team.shortName.toLowerCase(),
    conference: team.conference || (team.sport === 'nba' ? 'east' : 'nfc')
  };
}

async function fetchDynamicTeamOverview(team) {
  if (team.sport === 'nba') {
    const cfg = toEspnCfg(team);
    const [info, scoreboard, schedule, standings, news] = await Promise.all([
      fetchTeamInfo(cfg).catch(() => null),
      fetchScoreboard(cfg).catch(() => null),
      fetchSchedule(cfg).catch(() => null),
      fetchStandings(cfg).catch(() => null),
      fetchGenericTeamNews(team).catch(() => null)
    ]);
    return { team: info, scoreboard, schedule, standings, topNews: (news?.articles || []).slice(0, 8), serverTime: new Date().toISOString() };
  }
  if (team.sport === 'nfl') {
    const cfg = toEspnCfg(team);
    const [info, scoreboard, schedule, standings, news] = await Promise.all([
      fetchLionsTeamInfo(cfg).catch(() => null),
      fetchLionsScoreboard(cfg).catch(() => null),
      fetchLionsSchedule(cfg).catch(() => null),
      fetchNflStandings(cfg).catch(() => null),
      fetchGenericTeamNews(team).catch(() => null)
    ]);
    return { team: info, scoreboard, schedule, standings, topNews: (news?.articles || []).slice(0, 8), serverTime: new Date().toISOString() };
  }
  if (team.sport === 'soccer') return fetchGenericSoccerOverview(team);
  if (team.sport === 'cricket') return fetchGenericCricketOverview(team);
  throw new Error(`Unsupported sport: ${team.sport}`);
}

async function fetchDynamicTeamRoster(team, lastGameId = null) {
  if (team.sport === 'nba') {
    const cfg = toEspnCfg(team);
    const data = await fetchRosterAndStats(lastGameId, cfg);
    return {
      players: data.players,
      projectedStarters: data.projectedStarters,
      pistonsInjuries: data.pistonsInjuries,
      nextOpponentInjuries: null,
      nextOpponent: null,
      teamFourFactors: data.teamFourFactors,
      updatedAt: data.updatedAt
    };
  }
  if (team.sport === 'nfl') {
    const cfg = toEspnCfg(team);
    const data = await fetchLionsRosterAndStats(cfg);
    return {
      rosterCount: data.rosterCount,
      featuredStars: data.featuredStars,
      stats: data.stats,
      lionsInjuries: data.lionsInjuries,
      nextOpponentInjuries: null,
      nextOpponent: null,
      teamProfile: data.teamProfile,
      updatedAt: data.updatedAt
    };
  }
  if (team.sport === 'soccer') return fetchGenericSoccerRoster(team);
  return { players: [], updatedAt: new Date().toISOString() };
}

// Build Hub & Widget slices from any dynamic team's overview payload
function buildHubSliceForDynamicTeam(team, ov) {
  const calendar = [];
  const recentResults = [];
  const news = (ov?.topNews || []).slice(0, 8).map((a) => ({ ...a, teamKey: team.key, teamLabel: team.shortName }));

  if (team.sport === 'nba' || team.sport === 'nfl') {
    const boxSport = team.sport;
    const sportLbl = team.sport.toUpperCase();
    const liveG = ov?.scoreboard?.teamGame || ov?.scoreboard?.pistonsGame || ov?.scoreboard?.lionsGame;
    const isLive = liveG?.state === 'in';
    if (isLive) {
      calendar.push({
        teamKey: team.key, teamName: team.name, sport: sportLbl, competition: sportLbl,
        broadcast: (liveG.broadcasts || []).join(' / '), date: liveG.date, isLive: true,
        title: `${liveG.away.abbr} ${liveG.away.score} — ${liveG.home.abbr} ${liveG.home.score}`,
        sub: liveG.statusDetail || 'Live', badge: 'LIVE', gameId: liveG.id, boxSport, actionType: team.key
      });
      recentResults.push({
        teamKey: team.key, teamName: team.name, sport: sportLbl, date: liveG.date, isLive: true, outcome: 'LIVE',
        title: `${liveG.away.abbr} ${liveG.away.score} — ${liveG.home.abbr} ${liveG.home.score}`,
        scoreText: `${liveG.away.score}–${liveG.home.score}`, sub: liveG.statusDetail || 'Live', gameId: liveG.id, boxSport
      });
    }
    for (const g of (ov?.schedule?.upcomingGames || []).slice(0, 3)) {
      calendar.push({
        teamKey: team.key, teamName: team.name, sport: sportLbl, competition: sportLbl,
        broadcast: (g.broadcasts || []).join(' / '), date: g.date, isLive: false,
        title: `${team.name} ${g.isHome ? 'vs' : '@'} ${g.opponent?.name || ''}`,
        sub: g.weekText || g.venue || sportLbl, badge: sportLbl, gameId: g.id, boxSport, actionType: team.key
      });
    }
    for (const g of (ov?.schedule?.recentGames || []).slice(0, 3)) {
      recentResults.push({
        teamKey: team.key, teamName: team.name, sport: sportLbl, date: g.date, isLive: false,
        outcome: g.won ? 'W' : 'L',
        title: `${team.name} ${g.isHome ? 'vs' : '@'} ${g.opponent?.name || g.opponent?.shortName || ''}`,
        scoreText: `${g.detScore}–${g.oppScore}`, sub: `${g.weekText || sportLbl} · Final`, gameId: g.id, boxSport
      });
    }
    return {
      teamCard: {
        key: team.key, name: team.name, shortName: team.shortName, sport: sportLbl, hasFullCorner: true,
        logo: ov?.team?.logo || team.logo, record: ov?.team?.record || sportLbl,
        liveMatch: isLive ? liveG : null, nextMatch: ov?.schedule?.nextGame || null, lastMatch: ov?.schedule?.lastGame || null
      },
      calendar, recentResults, news
    };
  }

  if (team.sport === 'soccer') {
    const live = ov?.schedule?.liveGame;
    if (live) {
      calendar.push({
        teamKey: team.key, teamName: team.name, sport: team.leagueName, competition: live.competition,
        leagueSlug: live.leagueSlug, broadcast: (live.broadcasts || []).join(' / '), date: live.date, isLive: true,
        title: `${team.shortName} ${live.utdScore}–${live.oppScore} ${live.opponent?.shortName || ''}`,
        sub: `${live.competition} · ${live.statusDetail}`, badge: 'LIVE', gameId: live.id, boxSport: 'soccer', actionType: team.key
      });
      recentResults.push({
        teamKey: team.key, teamName: team.name, sport: team.leagueName, leagueSlug: live.leagueSlug,
        date: live.date, isLive: true, outcome: 'LIVE',
        title: `${team.shortName} ${live.isHome ? 'vs' : '@'} ${live.opponent?.name || ''}`,
        scoreText: `${live.utdScore}–${live.oppScore}`, sub: `${live.competition} · Live`, gameId: live.id, boxSport: 'soccer'
      });
    }
    for (const f of (ov?.schedule?.upcomingGames || []).slice(0, 3)) {
      calendar.push({
        teamKey: team.key, teamName: team.name, sport: team.leagueName, competition: f.competition,
        leagueSlug: f.leagueSlug, broadcast: (f.broadcasts || []).join(' / '), date: f.date, isLive: false,
        title: `${team.shortName} ${f.isHome ? 'vs' : '@'} ${f.opponent?.name || ''}`,
        sub: `${f.competition}${f.venue ? ` · ${f.venue}` : ''}`, badge: team.leagueName, gameId: f.id, boxSport: 'soccer', actionType: team.key
      });
    }
    for (const f of (ov?.schedule?.recentGames || []).slice(0, 3)) {
      recentResults.push({
        teamKey: team.key, teamName: team.name, sport: team.leagueName, leagueSlug: f.leagueSlug,
        date: f.date, isLive: false, outcome: f.outcome || 'FT',
        title: `${team.shortName} ${f.isHome ? 'vs' : '@'} ${f.opponent?.name || ''}`,
        scoreText: `${f.utdScore}–${f.oppScore}`, sub: `${f.competition} · FT`, gameId: f.id, boxSport: 'soccer'
      });
    }
    const st = ov?.standings?.teamStanding;
    return {
      teamCard: {
        key: team.key, name: team.name, shortName: team.shortName, sport: team.leagueName, hasFullCorner: true,
        logo: ov?.team?.logo || team.logo,
        record: st ? `${st.w}-${st.d}-${st.l} (${st.pts} pts)` : (ov?.team?.record || team.leagueName),
        liveMatch: live ? { ...live, scoreText: `${live.utdScore}–${live.oppScore}` } : null,
        nextMatch: ov?.schedule?.nextGame || null,
        lastMatch: ov?.schedule?.lastGame || null
      },
      calendar, recentResults, news
    };
  }

  // Cricket
  const live = ov?.schedule?.liveMatches?.[0] || null;
  if (live) {
    calendar.push({
      teamKey: team.key, teamName: team.name, sport: live.format || 'Cricket', competition: live.series || team.leagueName,
      broadcast: live.broadcast || 'Cricbuzz', date: live.date, isLive: true,
      title: live.matchLabel, sub: live.scoreLine ? `${live.scoreLine} · ${live.status || 'Live'}` : (live.status || 'Live'),
      badge: 'LIVE', gameId: live.matchId || null, boxSport: live.matchId ? 'cricket' : null, actionType: team.key
    });
    recentResults.push({
      teamKey: team.key, teamName: team.name, sport: live.format || 'Cricket', date: live.date, isLive: true, outcome: 'LIVE',
      title: live.matchLabel, scoreText: live.scoreLine || 'LIVE', sub: live.status || 'Live',
      gameId: live.matchId || null, boxSport: live.matchId ? 'cricket' : null
    });
  }
  for (const c of (ov?.schedule?.upcomingGames || []).slice(0, 3)) {
    calendar.push({
      teamKey: team.key, teamName: team.name, sport: c.format || 'Cricket', competition: c.series || team.leagueName,
      broadcast: c.broadcast || 'Cricbuzz', date: c.date, isLive: false,
      title: c.matchLabel, sub: `${c.series || team.leagueName}${c.venue ? ` · ${c.venue}` : ''}`,
      badge: c.format || 'Cricket', gameId: c.matchId || null, boxSport: null, actionType: team.key
    });
  }
  for (const c of (ov?.schedule?.recentGames || []).slice(0, 3)) {
    recentResults.push({
      teamKey: team.key, teamName: team.name, sport: c.format || 'Cricket', date: c.date, isLive: false,
      outcome: c.outcome || (c.won === true ? 'W' : c.won === false ? 'L' : 'FT'),
      title: c.matchLabel, scoreText: c.scoreLine || c.result || 'Final', sub: c.status || c.series || team.leagueName,
      gameId: c.matchId || null, boxSport: c.matchId ? 'cricket' : null
    });
  }
  return {
    teamCard: {
      key: team.key, name: team.name, shortName: team.shortName, sport: team.leagueName, hasFullCorner: true,
      logo: team.logo || '', record: team.leagueName,
      liveMatch: live ? { ...live, scoreText: live.scoreLine || live.status || 'LIVE', statusDetail: live.status || 'LIVE' } : null,
      nextMatch: ov?.schedule?.nextMatch || null,
      lastMatch: ov?.schedule?.lastMatch || null
    },
    calendar, recentResults, news
  };
}

function buildWidgetEntryForDynamicTeam(team, ov) {
  if (team.sport === 'cricket') {
    const live = ov?.schedule?.liveMatches?.[0] || null;
    const next = ov?.schedule?.nextMatch || null;
    const last = ov?.schedule?.lastMatch || null;
    return {
      key: team.key, name: team.name, shortName: team.shortName, abbr: team.abbr, sport: team.leagueName,
      accent: team.accent, logo: team.logo || '', record: team.leagueName, isLive: Boolean(live),
      live: live ? { summary: live.scoreLine || live.matchLabel || 'Live', statusDetail: live.status || 'LIVE', link: live.cricbuzzUrl || `/?team=${team.key}` } : null,
      next: next ? { label: next.matchLabel || `vs ${next.opponent}`, opponent: next.opponent || '', opponentAbbr: next.opponentShort || '', opponentLogo: '', isHome: true, date: next.date || '', broadcast: next.broadcast || 'Cricbuzz' } : null,
      last: last ? { result: last.scoreLine || last.result || 'Final', opponentAbbr: last.opponentShort || '', isHome: true } : null,
      deepLink: `/?team=${team.key}`
    };
  }
  if (team.sport === 'soccer') {
    const live = ov?.schedule?.liveGame || null;
    const next = ov?.schedule?.nextGame || null;
    const last = ov?.schedule?.lastGame || null;
    return {
      key: team.key, name: team.name, shortName: team.shortName, abbr: team.abbr, sport: team.leagueName,
      accent: team.accent, logo: ov?.team?.logo || team.logo, record: ov?.team?.record || team.leagueName, isLive: Boolean(live),
      live: live ? {
        away: live.isHome ? { abbr: live.opponent?.abbr || '', score: live.oppScore, logo: live.opponent?.logo || '' } : { abbr: team.abbr, score: live.utdScore, logo: team.logo },
        home: live.isHome ? { abbr: team.abbr, score: live.utdScore, logo: team.logo } : { abbr: live.opponent?.abbr || '', score: live.oppScore, logo: live.opponent?.logo || '' },
        statusDetail: live.statusDetail || 'LIVE',
        broadcast: (live.broadcasts || [])[0] || ''
      } : null,
      next: next ? { label: `${next.isHome ? 'vs' : '@'} ${next.opponent?.shortName || next.opponent?.abbr || ''}`, opponent: next.opponent?.shortName || '', opponentAbbr: next.opponent?.abbr || '', opponentLogo: next.opponent?.logo || '', isHome: Boolean(next.isHome), date: next.date || '', broadcast: (next.broadcasts || [])[0] || '' } : null,
      last: last ? { result: last.resultText || '', opponentAbbr: last.opponent?.abbr || '', isHome: Boolean(last.isHome) } : null,
      deepLink: `/?team=${team.key}`
    };
  }
  // NBA / NFL
  const boardGame = ov?.scoreboard?.teamGame || ov?.scoreboard?.pistonsGame || ov?.scoreboard?.lionsGame;
  const isLive = Boolean(boardGame && boardGame.state === 'in');
  const next = ov?.schedule?.nextGame || null;
  const last = ov?.schedule?.lastGame || null;
  return {
    key: team.key, name: team.name, shortName: team.shortName, abbr: team.abbr, sport: team.sport.toUpperCase(),
    accent: team.accent, logo: ov?.team?.logo || team.logo, record: ov?.team?.record || '', isLive,
    live: isLive ? {
      away: { abbr: boardGame.away?.abbr || '', name: boardGame.away?.shortName || '', score: String(boardGame.away?.score ?? '0'), logo: boardGame.away?.logo || '' },
      home: { abbr: boardGame.home?.abbr || '', name: boardGame.home?.shortName || '', score: String(boardGame.home?.score ?? '0'), logo: boardGame.home?.logo || '' },
      statusDetail: boardGame.statusDetail || 'LIVE',
      broadcast: (boardGame.broadcasts || [])[0] || ''
    } : null,
    next: next ? { label: `${next.isHome ? 'vs' : '@'} ${next.opponent?.abbr || next.opponent?.shortName || ''}`, opponent: next.opponent?.shortName || '', opponentAbbr: next.opponent?.abbr || '', opponentLogo: next.opponent?.logo || '', isHome: Boolean(next.isHome), date: next.date || '', broadcast: (next.broadcasts || [])[0] || '' } : null,
    last: last ? { result: last.resultText || '', opponentAbbr: last.opponent?.abbr || '', isHome: Boolean(last.isHome) } : null,
    deepLink: `/?team=${team.key}`
  };
}

module.exports = {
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
  fetchManUtdMatchSummary,
  buildHubSliceForDynamicTeam,
  buildWidgetEntryForDynamicTeam
};
