// SportsHub — Minimalist Multi-Team Sports Hub Core (All Teams Hub + Pistons + Lions + Shared Charts/Modals/Audio)

const DEFAULT_TEAMS = ['pistons', 'warriors', 'lions', 'niners', 'manutd', 'india', 'srh'];
const CURATED_SET = new Set(DEFAULT_TEAMS);
const MY_TEAMS_KEY = 'sportshub_my_teams_v1';
const CATALOG_LS_KEY = 'sportshub_catalog_v1';
const WATCH_REGION_KEY = 'sportshub_watch_region_v1';
const TV_PROVIDER_KEY = 'sportshub_tv_provider_v1';
const US_TV_PROVIDERS = {
  yttv: { label: 'YouTube TV', url: 'https://tv.youtube.com/live', pkg: 'com.google.android.apps.youtube.unplugged' },
  hulu: { label: 'Hulu', url: 'https://www.hulu.com/live-tv', pkg: 'com.hulu.plus' },
  fubo: { label: 'Fubo', url: 'https://www.fubo.tv/app', pkg: 'tv.fubo.mobile' }
};

const CANADA_TZ_RE = /^(Canada\/|America\/(Toronto|Vancouver|Edmonton|Winnipeg|Halifax|St_Johns|Regina|Moncton|Montreal|Whitehorse|Yellowknife|Iqaluit|Dawson|Dawson_Creek|Glace_Bay|Goose_Bay|Swift_Current|Rankin_Inlet|Resolute|Cambridge_Bay|Inuvik|Creston|Fort_Nelson|Thunder_Bay|Nipigon|Rainy_River|Atikokan|Blanc-Sablon|Pangnirtung|Coral_Harbour))$/i;

function detectViewerRegion() {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    if (/^Asia\/(Kolkata|Calcutta)$/i.test(tz)) return 'IN';
    if (CANADA_TZ_RE.test(tz)) return 'CA';
    const langs = (Array.isArray(navigator.languages) && navigator.languages.length ? navigator.languages : [navigator.language || '']);
    if (langs.some((l) => /(?:^|[-_])IN$/i.test(String(l || '').trim()))) return 'IN';
    if (langs.some((l) => /(?:^|[-_])CA$/i.test(String(l || '').trim()))) return 'CA';
  } catch { /* ignore */ }
  return 'US';
}

function loadWatchRegionPref() {
  try {
    const qp = (new URLSearchParams(location.search).get('region') || '').trim().toUpperCase();
    if (qp === 'IN' || qp === 'US' || qp === 'CA') {
      localStorage.setItem(WATCH_REGION_KEY, qp);
      return qp;
    }
    if (qp === 'AUTO') {
      localStorage.setItem(WATCH_REGION_KEY, 'auto');
      return 'auto';
    }
    const saved = (localStorage.getItem(WATCH_REGION_KEY) || '').trim();
    if (saved === 'IN' || saved === 'US' || saved === 'CA' || saved === 'auto') return saved;
  } catch { /* ignore */ }
  return 'auto';
}

function loadTvProviderPref() {
  try {
    const qp = (new URLSearchParams(location.search).get('tv') || '').trim().toLowerCase();
    if (qp === 'none' || US_TV_PROVIDERS[qp]) {
      localStorage.setItem(TV_PROVIDER_KEY, qp);
      return qp;
    }
    const saved = (localStorage.getItem(TV_PROVIDER_KEY) || '').trim().toLowerCase();
    if (saved === 'none' || US_TV_PROVIDERS[saved]) return saved;
  } catch { /* ignore */ }
  return 'none';
}

function loadSavedTeams() {
  try {
    const qp = new URLSearchParams(location.search).get('teams');
    if (qp) {
      const fromUrl = qp.toLowerCase().split(',').map((s) => s.trim()).filter(Boolean).slice(0, 12);
      if (fromUrl.length) {
        localStorage.setItem(MY_TEAMS_KEY, JSON.stringify(fromUrl));
        return fromUrl;
      }
    }
    const raw = localStorage.getItem(MY_TEAMS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed.slice(0, 12);
    }
  } catch { /* ignore */ }
  return [...DEFAULT_TEAMS];
}

const APP = {
  team: 'hub', // hub | any curated or catalog team key
  tab: 'overview', // overview | games | standings | markets | stats | media | buzz | cap
  myTeams: loadSavedTeams(),
  watchRegionPref: loadWatchRegionPref(), // auto | US | CA | IN
  tvProviderPref: loadTvProviderPref(), // none | yttv | hulu | fubo
  catalog: null,
  catalogByKey: {},
  pistonsAccent: localStorage.getItem('pc_accent') || 'pistons-teal',
  lionsAccent: localStorage.getItem('lc_accent') || 'lions-honolulu',
  cache: {},
  ui: {
    hubSchedMode: 'recent', // recent | upcoming
    hubSchedExpanded: false,
    gamesMode: 'recent', // recent | upcoming
    hubNewsFilter: 'all',
    conf: 'east', // NBA east/west, NFL nfc/afc
    marketGameId: null,
    marketMetric: 'spread',
    pistonsStatMode: 'perGame',
    pistonsSortKey: 'pts',
    pistonsSortDir: 'desc',
    lionsStatCat: 'passing',
    mediaMode: 'videos', // videos | podcasts
    videoCat: 'all',
    videoPlayer: '',
    hubVideoTeam: 'all',
    buzzMode: 'news', // news | wire | reddit | rumors
    redditCat: 'all',
    search: '',
    calcSelected: new Set(),
    pickerLeague: 'all',
    pickerQuery: '',
    pickerDraft: null,
    indiaFormat: 'ALL',
    indiaXi: new Set(['Shubman Gill', 'Yashasvi Jaiswal', 'Rishabh Pant', 'Suryakumar Yadav', 'Hardik Pandya', 'Ravindra Jadeja', 'Axar Patel', 'Jasprit Bumrah', 'Mohammed Siraj', 'Kuldeep Yadav', 'Arshdeep Singh']),
    srhXii: new Set(['Abhishek Sharma', 'Ishan Kishan', 'Rachin Ravindra', 'Heinrich Klaasen', 'Nitish Kumar Reddy', 'Shimron Hetmyer', 'Aniket Verma', 'Pat Cummins (c)', 'Bailapudi Yeswanth', 'T. Natarajan', 'Khaleel Ahmed', 'Harsh Dubey'])
  },
  lastSync: null,
  countdownTimer: null
};

const TEAM_META = {
  hub: { name: 'SportsHub', shortName: 'SportsHub', logo: '/sportshub-icon-192.png', statsLabel: 'Stats', capLabel: 'Cap', isCurated: true },
  pistons: { name: 'Pistons', shortName: 'Pistons', sport: 'nba', logo: 'https://a.espncdn.com/i/teamlogos/nba/500/det.png', statsLabel: 'Stats', capLabel: 'Cap', isCurated: true },
  warriors: { name: 'Warriors', shortName: 'Warriors', sport: 'nba', logo: 'https://a.espncdn.com/i/teamlogos/nba/500/gs.png', statsLabel: 'Stats', capLabel: 'Cap', isCurated: true },
  lions: { name: 'Lions', shortName: 'Lions', sport: 'nfl', logo: 'https://a.espncdn.com/i/teamlogos/nfl/500/det.png', statsLabel: 'Stats', capLabel: 'Cap', isCurated: true },
  niners: { name: '49ers', shortName: '49ers', sport: 'nfl', logo: 'https://a.espncdn.com/i/teamlogos/nfl/500/sf.png', statsLabel: 'Stats', capLabel: 'Cap', isCurated: true },
  manutd: { name: 'Man Utd', shortName: 'Man Utd', sport: 'soccer', league: 'eng.1', leagueName: 'Premier League', logo: 'https://a.espncdn.com/i/teamlogos/soccer/500/360.png', statsLabel: 'Squad', capLabel: 'Wages', isCurated: true },
  india: { name: 'India', shortName: 'India', sport: 'cricket', league: 'cricket-intl', leagueName: 'Intl Cricket', logo: 'https://a.espncdn.com/i/teamlogos/cricket/500/6.png', statsLabel: 'Squad', capLabel: 'Contracts', isCurated: true },
  srh: { name: 'Sunrisers', shortName: 'SRH', sport: 'cricket', league: 'ipl', leagueName: 'TATA IPL', logo: '/srh-logo.svg', statsLabel: 'Squad', capLabel: 'Purse', isCurated: true }
};

function getTeamMeta(key) {
  if (TEAM_META[key]) return TEAM_META[key];
  const c = APP.catalogByKey[key];
  if (c) {
    return {
      ...c,
      name: c.shortName || c.name,
      fullName: c.name,
      statsLabel: c.sport === 'soccer' || c.sport === 'cricket' ? 'Squad' : 'Stats',
      capLabel: 'Cap',
      isCurated: Boolean(c.isCurated)
    };
  }
  const hubTeam = APP.cache[getHubCacheKey()]?.teams?.[key];
  if (hubTeam) {
    return {
      key,
      name: hubTeam.shortName || hubTeam.name || key,
      shortName: hubTeam.shortName || key,
      fullName: hubTeam.name || key,
      sport: hubTeam.sport?.toLowerCase() === 'nba' ? 'nba' : hubTeam.sport?.toLowerCase() === 'nfl' ? 'nfl' : (key.startsWith('crk-') || key.startsWith('ipl-') ? 'cricket' : 'soccer'),
      logo: hubTeam.logo || '',
      statsLabel: 'Stats',
      capLabel: 'Cap',
      isCurated: false
    };
  }
  return { key, name: key, shortName: key, logo: '', statsLabel: 'Stats', capLabel: 'Cap', isCurated: false };
}

function isCustomLineup() {
  return APP.myTeams.length !== DEFAULT_TEAMS.length || APP.myTeams.some((k, i) => k !== DEFAULT_TEAMS[i]);
}

function getHubCacheKey() {
  return isCustomLineup() ? `hub_${APP.myTeams.join('_')}` : 'hub';
}

function hydrateCatalogCache() {
  try {
    const raw = localStorage.getItem(CATALOG_LS_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.teams) && (Date.now() - (parsed.ts || 0)) < 12 * 3600 * 1000) {
      APP.catalog = parsed;
      APP.catalogByKey = {};
      for (const t of parsed.teams) APP.catalogByKey[t.key] = t;
    }
  } catch { /* ignore */ }
}

let catalogLoadPromise = null;
async function ensureCatalog() {
  if (APP.catalog && APP.catalog.teams?.length > 20) return APP.catalog;
  if (catalogLoadPromise) return catalogLoadPromise;
  catalogLoadPromise = fetch('/api/catalog')
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (data && Array.isArray(data.teams)) {
        APP.catalog = data;
        APP.catalogByKey = {};
        for (const t of data.teams) APP.catalogByKey[t.key] = t;
        try { localStorage.setItem(CATALOG_LS_KEY, JSON.stringify({ ...data, ts: Date.now() })); } catch { /* ignore */ }
      }
      return APP.catalog;
    })
    .catch(() => APP.catalog)
    .finally(() => { catalogLoadPromise = null; });
  return catalogLoadPromise;
}

// ---------- Utilities ----------
function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function fmtMoney(n, sym = '$') {
  if (!n || n <= 0) return '—';
  if (n >= 1e6) return `${sym}${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `${sym}${Math.round(n / 1e3)}K`;
  return `${sym}${Math.round(Number(n)).toLocaleString()}`;
}
function fmtSpread(v) {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return '—';
  const n = Number(v);
  return n === 0 ? 'PK' : (n > 0 ? `+${n}` : `${n}`);
}
function fmtMl(v) {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return '—';
  const n = Number(v);
  return n > 0 ? `+${n}` : `${n}`;
}
function fmtProvider(name) {
  return String(name || '').replace(/\bDraft\s+Kings\b/gi, 'DraftKings').trim();
}
function crestHtml(src, size = 'sm', extraStyle = '') {
  if (!src) return '';
  return `<span class="crest-chip crest-chip-${size}"${extraStyle ? ` style="${extraStyle}"` : ''}><img src="${esc(src)}" alt="" loading="lazy"/></span>`;
}
const IS_ANDROID = /Android/i.test(navigator.userAgent || '');
const IS_IOS = /iPhone|iPad|iPod/i.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

function toAndroidIntent(intentUrl, pkg, fallbackUrl = intentUrl) {
  if (!IS_ANDROID || !pkg) return fallbackUrl || intentUrl;
  const clean = String(intentUrl || '').replace(/^https?:\/\//i, '');
  return `intent://${clean}#Intent;scheme=https;package=${pkg};S.browser_fallback_url=${encodeURIComponent(fallbackUrl || intentUrl)};end`;
}

function tvProviderWatchInfo(channelLabel) {
  const prov = US_TV_PROVIDERS[APP.tvProviderPref];
  if (!prov) return null;
  return {
    label: `${channelLabel} · ${prov.label}`,
    url: toAndroidIntent(prov.url, prov.pkg),
    isApp: IS_ANDROID
  };
}

function getUsWatchInfo(broadcastRaw, teamKey = '', competition = '', matchId = '') {
  const list = Array.isArray(broadcastRaw) ? broadcastRaw : [broadcastRaw];
  const raw = list.filter(Boolean).join(' / ').trim();
  const s = raw.toLowerCase();
  const comp = String(competition || '').toLowerCase();
  const cleanMatchId = String(matchId || '').replace(/[^0-9]/g, '');
  const meta = getTeamMeta(teamKey);
  const sport = meta?.sport || '';

  // Cricket: open directly in Cricbuzz app to the exact match
  if (s.includes('cricbuzz') || s.includes('willow') || sport === 'cricket' || teamKey === 'india' || teamKey === 'srh') {
    const webUrl = cleanMatchId
      ? `https://www.cricbuzz.com/live-cricket-scores/${cleanMatchId}`
      : 'https://www.cricbuzz.com/cricket-match/live-scores';
    return { label: 'Cricbuzz', url: toAndroidIntent(webUrl, 'com.cricbuzz.android'), isApp: IS_ANDROID };
  }

  // Regional NBA RSNs (NBCSBA, FanDuel, Spectrum, MSG, YES, etc.) -> NBA App
  if ((s.includes('nbcsba') || s.includes('bay area') || s.includes('spectrum') || s.includes('msg') || s.includes('yes')) && sport === 'nba') {
    return { label: 'NBA App', url: toAndroidIntent('https://www.nba.com/games', 'com.nbaimd.gametime.nba2011'), isApp: IS_ANDROID };
  }

  if (s.includes('peacock') || s.includes('nbc')) {
    if (s.includes('nbc')) {
      const viaTv = tvProviderWatchInfo('NBC');
      if (viaTv) return viaTv;
    }
    return {
      label: s.includes('nbc') ? 'NBC / Peacock' : 'Peacock',
      url: toAndroidIntent('https://www.peacocktv.com/deeplink', 'com.peacocktv.peacockandroid', IS_IOS ? 'https://www.peacocktv.com/deeplink' : 'https://www.peacocktv.com/watch/sports'),
      isApp: IS_ANDROID
    };
  }
  if (s.includes('apple tv') || comp.includes('mls')) {
    return { label: 'Apple TV', url: 'https://tv.apple.com/sports', isApp: false };
  }
  if (s.includes('usa net') || s === 'usa' || /\busa\b/.test(s)) {
    const viaTv = tvProviderWatchInfo('USA');
    if (viaTv) return viaTv;
    return {
      label: 'USA Network',
      url: toAndroidIntent('https://www.usanetwork.com/live', 'com.usanetwork.watcher'),
      isApp: IS_ANDROID
    };
  }
  if (s.includes('prime') || s.includes('amazon')) {
    return { label: 'Prime Video', url: toAndroidIntent('https://www.primevideo.com/sports', 'com.amazon.avod.thirdpartyclient'), isApp: IS_ANDROID };
  }
  if (s.includes('netflix')) {
    return { label: 'Netflix', url: toAndroidIntent('https://www.netflix.com/', 'com.netflix.mediaclient'), isApp: IS_ANDROID };
  }
  if (s.includes('paramount') || /\bcbs\b/.test(s)) {
    if (/\bcbs\b/.test(s)) {
      const viaTv = tvProviderWatchInfo('CBS');
      if (viaTv) return viaTv;
    }
    return { label: /\bcbs\b/.test(s) ? 'CBS / Paramount+' : 'Paramount+', url: toAndroidIntent('https://www.paramountplus.com/live-tv/stream/', 'com.cbs.app'), isApp: IS_ANDROID };
  }
  if (s.includes('espn') || /\babc\b/.test(s)) {
    const hasAbc = /\babc\b/.test(s);
    const hasEspnPlus = s.includes('espn+') || s.includes('espn plus');
    const linearEspn = /\bespn(?:\s|2|u|news|\/|,|$)/i.test(s.replace(/espn\+|espn\s+plus/gi, ''));
    if (hasAbc || linearEspn) {
      const ch = hasAbc ? 'ABC' : (s.includes('espn2') ? 'ESPN2' : 'ESPN');
      const viaTv = tvProviderWatchInfo(ch);
      if (viaTv) return viaTv;
    }
    const lbl = (hasEspnPlus && !hasAbc && !linearEspn) ? 'ESPN+' : (hasAbc ? 'ABC / ESPN' : 'ESPN');
    return { label: lbl, url: toAndroidIntent('https://www.espn.com/watch/', 'com.espn.score_center'), isApp: IS_ANDROID };
  }
  if (s.includes('fox') || s.includes('fs1')) {
    const ch = s.includes('fs1') ? 'FS1' : 'FOX';
    const viaTv = tvProviderWatchInfo(ch);
    if (viaTv) return viaTv;
    return { label: s.includes('fs1') ? 'FS1' : 'FOX Sports', url: toAndroidIntent('https://www.foxsports.com/live', 'com.foxsports.android'), isApp: IS_ANDROID };
  }
  if (s.includes('nfl net') || s.includes('nfl+')) {
    if (s.includes('nfl net')) {
      const viaTv = tvProviderWatchInfo('NFL Net');
      if (viaTv) return viaTv;
    }
    return { label: 'NFL App', url: toAndroidIntent('https://www.nfl.com/plus/games', 'com.gotv.nflgamecenter.us.lite'), isApp: IS_ANDROID };
  }
  if (s.includes('tnt') || s.includes('tbs') || s.includes('trutv') || /\bmax\b/.test(s)) {
    if (s.includes('tnt') || s.includes('tbs') || s.includes('trutv')) {
      const ch = s.includes('tnt') ? 'TNT' : (s.includes('tbs') ? 'TBS' : 'truTV');
      const viaTv = tvProviderWatchInfo(ch);
      if (viaTv) return viaTv;
    }
    return { label: 'Max / TNT', url: 'https://play.max.com/sports', isApp: false };
  }
  if (s.includes('league pass') || s.includes('nba tv') || s.includes('nbatv') || s.includes('fanduel') || s.includes('fdsn') || s.includes('bally') || sport === 'nba') {
    if (s.includes('nba tv') || s.includes('nbatv')) {
      const viaTv = tvProviderWatchInfo('NBA TV');
      if (viaTv) return viaTv;
    }
    const lbl = s.includes('nba tv') || s.includes('nbatv') ? 'NBA TV' : 'NBA App';
    return { label: lbl, url: toAndroidIntent('https://www.nba.com/games', 'com.nbaimd.gametime.nba2011'), isApp: IS_ANDROID };
  }

  // Smart USA competition-based fallbacks for Soccer & NFL
  if (sport === 'soccer' || teamKey === 'manutd') {
    if (comp.includes('champions') || comp.includes('europa') || comp.includes('ucl') || comp.includes('serie a') || meta?.league === 'ita.1') {
      return { label: 'Paramount+', url: toAndroidIntent('https://www.paramountplus.com/live-tv/stream/', 'com.cbs.app'), isApp: IS_ANDROID };
    }
    if (comp.includes('la liga') || comp.includes('laliga') || comp.includes('copa del rey') || comp.includes('bundesliga') || comp.includes('fa cup') || comp.includes('carabao') || meta?.league === 'esp.1' || meta?.league === 'ger.1') {
      return { label: 'ESPN+', url: toAndroidIntent('https://www.espn.com/watch/', 'com.espn.score_center'), isApp: IS_ANDROID };
    }
    if (comp.includes('ligue 1') || meta?.league === 'fra.1') {
      return { label: 'beIN Sports', url: 'https://www.beinsports.com/en-us', isApp: false };
    }
    return {
      label: 'Peacock',
      url: toAndroidIntent('https://www.peacocktv.com/deeplink', 'com.peacocktv.peacockandroid', IS_IOS ? 'https://www.peacocktv.com/deeplink' : 'https://www.peacocktv.com/watch/sports'),
      isApp: IS_ANDROID
    };
  }
  if (sport === 'nfl' || teamKey === 'lions' || teamKey === 'niners') {
    return { label: raw || 'NFL App', url: toAndroidIntent('https://www.nfl.com/plus/games', 'com.gotv.nflgamecenter.us.lite'), isApp: IS_ANDROID };
  }
  return raw ? { label: raw, url: toAndroidIntent('https://www.espn.com/watch/', 'com.espn.score_center'), isApp: IS_ANDROID } : null;
}
const REGION_META = {
  US: { flag: '🇺🇸', name: 'US', label: '🇺🇸 US', next: 'CA' },
  CA: { flag: '🇨🇦', name: 'Canada', label: '🇨🇦 CA', next: 'IN' },
  IN: { flag: '🇮🇳', name: 'India', label: '🇮🇳 IN', next: 'US' }
};

function getEffectiveWatchRegion() {
  return APP.watchRegionPref === 'auto' ? detectViewerRegion() : APP.watchRegionPref;
}

function syncWatchRegionBtn() {
  const btn = document.getElementById('watchRegionBtn');
  if (!btn) return;
  const eff = getEffectiveWatchRegion();
  const meta = REGION_META[eff] || REGION_META.US;
  const tvProv = eff === 'US' ? US_TV_PROVIDERS[APP.tvProviderPref] : null;
  const lblEl = document.getElementById('watchRegionLabel');
  if (lblEl) lblEl.textContent = meta.label;
  else btn.textContent = meta.label;
  btn.classList.toggle('region-in', eff === 'IN');
  btn.classList.toggle('region-ca', eff === 'CA');
  btn.classList.toggle('region-tv', Boolean(tvProv));
  const modeLabel = APP.watchRegionPref === 'auto' ? `Auto (${meta.name})` : `Manual (${meta.name})`;
  const tvNote = tvProv ? ` · ${tvProv.label}` : '';
  btn.title = `Watch settings: ${modeLabel}${tvNote} — tap to change country or TV provider`;
  btn.setAttribute('aria-label', `Watch settings: ${meta.name}${tvNote}. Tap to change country or TV provider`);
}

function renderWatchModal() {
  const body = document.getElementById('watchModalBody');
  if (!body) return;
  const detectedReg = detectViewerRegion();
  const detectedName = (REGION_META[detectedReg] || REGION_META.US).name;
  const regPref = APP.watchRegionPref;
  const effReg = getEffectiveWatchRegion();
  const tvPref = APP.tvProviderPref || 'none';

  const tvProviderHtml = effReg === 'US' ? `
    <div class="picker-region-row">
      <div class="picker-region-meta">
        <span class="picker-region-title">US TV Provider</span>
        <span class="picker-region-hint">Routes USA, NBC, FOX, CBS, ESPN &amp; TNT · Peacock &amp; Prime stay native</span>
      </div>
      <div class="seg-bar" role="group" aria-label="US TV Provider">
        <button class="seg-btn ${tvPref === 'none' ? 'active' : ''}" onclick="setTvProvider('none')">Network Apps</button>
        <button class="seg-btn ${tvPref === 'yttv' ? 'active' : ''}" onclick="setTvProvider('yttv')">YouTube TV</button>
        <button class="seg-btn ${tvPref === 'hulu' ? 'active' : ''}" onclick="setTvProvider('hulu')">Hulu Live</button>
        <button class="seg-btn ${tvPref === 'fubo' ? 'active' : ''}" onclick="setTvProvider('fubo')">Fubo</button>
      </div>
    </div>
  ` : `
    <div class="picker-region-row">
      <div class="picker-region-meta">
        <span class="picker-region-title">${effReg === 'CA' ? '🇨🇦 Canada Watch Apps' : '🇮🇳 India Watch Apps'}</span>
        <span class="picker-region-hint">${effReg === 'CA'
          ? 'Fubo (EPL) · DAZN (NFL/UCL) · TSN+ &amp; Sportsnet+ (NBA) · Willow TV (Cricket)'
          : 'JioHotstar (IPL/EPL) · SonyLIV · FanCode · NBA App · Cricbuzz'}</span>
      </div>
    </div>
  `;

  body.innerHTML = `
    <div>
      <div class="picker-region-row">
        <div class="picker-region-meta">
          <span class="picker-region-title">Watch Links Country</span>
          <span class="picker-region-hint">Auto detects ${detectedName} · override anytime for VPN</span>
        </div>
        <div class="seg-bar" role="group" aria-label="Watch links region">
          <button class="seg-btn ${regPref === 'auto' ? 'active' : ''}" onclick="setWatchRegion('auto')">Auto (${detectedReg})</button>
          <button class="seg-btn ${regPref === 'US' ? 'active' : ''}" onclick="setWatchRegion('US')">🇺🇸 US</button>
          <button class="seg-btn ${regPref === 'CA' ? 'active' : ''}" onclick="setWatchRegion('CA')">🇨🇦 Canada</button>
          <button class="seg-btn ${regPref === 'IN' ? 'active' : ''}" onclick="setWatchRegion('IN')">🇮🇳 India</button>
        </div>
      </div>
      ${tvProviderHtml}
      <div class="watch-modal-foot">
        <button class="seg-btn active" onclick="document.getElementById('watchModal').classList.add('hidden')">Done</button>
      </div>
    </div>
  `;
}

function openWatchModal() {
  renderWatchModal();
  document.getElementById('watchModal')?.classList.remove('hidden');
}

window.setWatchRegion = (pref) => {
  const val = (pref === 'IN' || pref === 'US' || pref === 'CA') ? pref : 'auto';
  APP.watchRegionPref = val;
  try { localStorage.setItem(WATCH_REGION_KEY, val); } catch { /* ignore */ }
  syncWatchRegionBtn();
  renderCurrent();
  const modal = document.getElementById('watchModal');
  if (modal && !modal.classList.contains('hidden')) renderWatchModal();
  trackEvent('region_switch', { region: getEffectiveWatchRegion() });
};

window.setTvProvider = (pref) => {
  const val = US_TV_PROVIDERS[pref] ? pref : 'none';
  APP.tvProviderPref = val;
  try { localStorage.setItem(TV_PROVIDER_KEY, val); } catch { /* ignore */ }
  syncWatchRegionBtn();
  renderCurrent();
  const modal = document.getElementById('watchModal');
  if (modal && !modal.classList.contains('hidden')) renderWatchModal();
  trackEvent('tv_provider_switch', { appLabel: val });
};

function getCanadaWatchInfo(broadcastRaw, teamKey = '', competition = '', matchId = '') {
  const list = Array.isArray(broadcastRaw) ? broadcastRaw : [broadcastRaw];
  const raw = list.filter(Boolean).join(' / ').trim();
  const s = raw.toLowerCase();
  const comp = String(competition || '').toLowerCase();
  const meta = getTeamMeta(teamKey);
  const sport = meta?.sport || '';

  // Cricket (Canada): Willow by Cricbuzz holds IPL, ICC & India home/most bilateral rights in Canada
  if (sport === 'cricket' || teamKey === 'india' || teamKey === 'srh' || s.includes('cricbuzz') || s.includes('willow')) {
    return {
      label: 'Willow TV',
      url: toAndroidIntent('https://www.willow.tv/', 'tv.willow', IS_IOS ? 'https://www.willow.tv/' : 'https://cricket.willow.tv/canada/'),
      isApp: IS_ANDROID
    };
  }

  // MLS: global on Apple TV (with select Canadian club matches simulcast on TSN)
  if (s.includes('apple tv') || comp.includes('mls') || meta?.league === 'usa.1') {
    return { label: 'Apple TV', url: 'https://tv.apple.com/sports', isApp: false };
  }

  // Soccer (Canada)
  if (sport === 'soccer' || teamKey === 'manutd') {
    if (comp.includes('fa cup') || comp.includes('community shield')) {
      return {
        label: 'Sportsnet+',
        url: toAndroidIntent('https://watch.sportsnet.ca/', 'com.rogers.sportsnet.sportsnet'),
        isApp: IS_ANDROID
      };
    }
    if (comp.includes('la liga') || comp.includes('laliga') || comp.includes('copa del rey') || meta?.league === 'esp.1') {
      return {
        label: 'TSN+',
        url: toAndroidIntent('https://www.tsn.ca/live', 'ca.tsn.mobile.android'),
        isApp: IS_ANDROID
      };
    }
    if (comp.includes('champions') || comp.includes('europa') || comp.includes('conference') || comp.includes('ucl') || comp.includes('bundesliga') || comp.includes('dfb') || comp.includes('carabao') || comp.includes('efl') || meta?.league === 'ger.1') {
      return {
        label: 'DAZN',
        url: toAndroidIntent('https://www.dazn.com/en-CA/home', 'com.dazn'),
        isApp: IS_ANDROID
      };
    }
    if (comp.includes('ligue 1') || meta?.league === 'fra.1') {
      return { label: 'beIN Sports', url: 'https://www.beinsports.com/en-ca', isApp: false };
    }
    // Premier League (exclusive in Canada) & Serie A / Coppa Italia -> Fubo Canada
    return {
      label: 'Fubo',
      url: toAndroidIntent('https://www.fubo.tv/app', 'tv.fubo.mobile'),
      isApp: IS_ANDROID
    };
  }

  // NBA (Canada): Prime Video marquee, Sportsnet+ / TSN+ national & Raptors broadcasts, NBA App League Pass for out-of-market
  if (sport === 'nba' || comp.includes('nba')) {
    if (s.includes('prime') || s.includes('amazon')) {
      return {
        label: 'Prime Video',
        url: toAndroidIntent('https://www.primevideo.com/sports', 'com.amazon.avod.thirdpartyclient'),
        isApp: IS_ANDROID
      };
    }
    if (s.includes('sportsnet') || teamKey === 'nba-28') {
      return {
        label: 'Sportsnet+',
        url: toAndroidIntent('https://watch.sportsnet.ca/', 'com.rogers.sportsnet.sportsnet'),
        isApp: IS_ANDROID
      };
    }
    if (s.includes('tsn') || s.includes('espn') || /\babc\b/.test(s) || s.includes('tnt')) {
      return {
        label: 'TSN+',
        url: toAndroidIntent('https://www.tsn.ca/live', 'ca.tsn.mobile.android'),
        isApp: IS_ANDROID
      };
    }
    return {
      label: 'NBA App',
      url: toAndroidIntent('https://www.nba.com/games', 'com.nbaimd.gametime.nba2011'),
      isApp: IS_ANDROID
    };
  }

  // NFL (Canada): DAZN (NFL Game Pass carries every NFL game live in Canada); TSN+ when explicitly tagged
  if (sport === 'nfl' || teamKey === 'lions' || teamKey === 'niners' || comp.includes('nfl')) {
    if (s.includes('tsn')) {
      return {
        label: 'TSN+',
        url: toAndroidIntent('https://www.tsn.ca/live', 'ca.tsn.mobile.android'),
        isApp: IS_ANDROID
      };
    }
    return {
      label: 'DAZN',
      url: toAndroidIntent('https://www.dazn.com/en-CA/l/nfl-game-pass', 'com.dazn'),
      isApp: IS_ANDROID
    };
  }

  return {
    label: 'Sportsnet+',
    url: toAndroidIntent('https://watch.sportsnet.ca/', 'com.rogers.sportsnet.sportsnet'),
    isApp: IS_ANDROID
  };
}

function getIndiaWatchInfo(broadcastRaw, teamKey = '', competition = '', matchId = '') {
  const list = Array.isArray(broadcastRaw) ? broadcastRaw : [broadcastRaw];
  const raw = list.filter(Boolean).join(' / ').trim();
  const s = raw.toLowerCase();
  const comp = String(competition || '').toLowerCase();
  const ctx = `${comp} ${s}`;
  const meta = getTeamMeta(teamKey);
  const sport = meta?.sport || '';

  // Cricket (India): SonyLIV for Eng/NZ/SL away tours & Asia Cup; JioHotstar for IPL, ICC & India home
  if (sport === 'cricket' || teamKey === 'india' || teamKey === 'srh' || s.includes('cricbuzz') || s.includes('willow')) {
    if (/(tour of (england|new zealand|sri lanka)|in (england|new zealand|sri lanka)|asia cup|sonyliv|sony sports)/i.test(ctx)) {
      return {
        label: 'SonyLIV',
        url: toAndroidIntent('https://www.sonyliv.com/custompage/sports-2245', 'com.sonyliv'),
        isApp: IS_ANDROID
      };
    }
    return {
      label: 'JioHotstar',
      url: toAndroidIntent('https://www.hotstar.com/in/sports/cricket', 'in.startv.hotstar'),
      isApp: IS_ANDROID
    };
  }

  // MLS: global on Apple TV
  if (s.includes('apple tv') || comp.includes('mls') || meta?.league === 'usa.1') {
    return { label: 'Apple TV', url: 'https://tv.apple.com/sports', isApp: false };
  }

  // Soccer (India)
  if (sport === 'soccer' || teamKey === 'manutd') {
    if (comp.includes('la liga') || comp.includes('laliga') || comp.includes('copa del rey') || comp.includes('carabao') || comp.includes('efl cup') || comp.includes('ligue 1') || meta?.league === 'esp.1' || meta?.league === 'fra.1') {
      return {
        label: 'FanCode',
        url: toAndroidIntent('https://www.fancode.com/football', 'com.dream11sportsguru'),
        isApp: IS_ANDROID
      };
    }
    if (comp.includes('champions') || comp.includes('europa') || comp.includes('conference') || comp.includes('ucl') || comp.includes('bundesliga') || comp.includes('fa cup') || meta?.league === 'ger.1') {
      return {
        label: 'SonyLIV',
        url: toAndroidIntent('https://www.sonyliv.com/custompage/sports-2245', 'com.sonyliv'),
        isApp: IS_ANDROID
      };
    }
    if (comp.includes('serie a') || meta?.league === 'ita.1') {
      return {
        label: 'DAZN',
        url: toAndroidIntent('https://www.dazn.com/en-IN/home', 'com.dazn'),
        isApp: IS_ANDROID
      };
    }
    // Premier League default (Man Utd & EPL)
    return {
      label: 'JioHotstar',
      url: toAndroidIntent('https://www.hotstar.com/in/sports/football', 'in.startv.hotstar'),
      isApp: IS_ANDROID
    };
  }

  // NBA (India): Prime Video marquee/League Pass or NBA App League Pass
  if (sport === 'nba' || comp.includes('nba')) {
    if (s.includes('prime') || s.includes('amazon')) {
      return {
        label: 'Prime Video',
        url: toAndroidIntent('https://www.primevideo.com/sports', 'com.amazon.avod.thirdpartyclient'),
        isApp: IS_ANDROID
      };
    }
    return {
      label: 'NBA App',
      url: toAndroidIntent('https://www.nba.com/games', 'com.nbaimd.gametime.nba2011'),
      isApp: IS_ANDROID
    };
  }

  // NFL (India): NFL Game Pass on DAZN
  if (sport === 'nfl' || teamKey === 'lions' || teamKey === 'niners' || comp.includes('nfl')) {
    return {
      label: 'DAZN',
      url: toAndroidIntent('https://www.dazn.com/en-IN/l/nfl-game-pass', 'com.dazn'),
      isApp: IS_ANDROID
    };
  }

  return {
    label: 'JioHotstar',
    url: toAndroidIntent('https://www.hotstar.com/in/sports', 'in.startv.hotstar'),
    isApp: IS_ANDROID
  };
}

const VISITOR_ID_KEY = 'sportshub_vid_v1';
function getOrCreateVisitorId() {
  try {
    let id = localStorage.getItem(VISITOR_ID_KEY);
    if (id && /^[a-zA-Z0-9_-]{8,48}$/.test(id)) return id;
    const rand = (window.crypto?.randomUUID ? crypto.randomUUID().replace(/-/g, '') : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`).slice(0, 20);
    id = `v_${rand}`;
    localStorage.setItem(VISITOR_ID_KEY, id);
    return id;
  } catch {
    return 'v_anon_session';
  }
}

function detectDeviceKind() {
  const w = window.innerWidth || 0;
  const h = window.innerHeight || 0;
  const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  if (window.matchMedia && (window.matchMedia('(horizontal-viewport-segments: 2)').matches || window.matchMedia('(device-posture: folded)').matches)) {
    return 'foldable';
  }
  if (isTouch && w >= 680 && w <= 960 && h >= 560 && h <= 820) return 'foldable';
  if (w < 680) return 'mobile';
  if (isTouch && w < 1100) return 'tablet';
  return 'desktop';
}

function trackEvent(type, extra = {}) {
  try {
    const payload = {
      visitorId: getOrCreateVisitorId(),
      type,
      region: getEffectiveWatchRegion(),
      device: detectDeviceKind(),
      isPwa: Boolean(window.matchMedia?.('(display-mode: standalone)').matches || window.navigator?.standalone),
      tz: Intl.DateTimeFormat().resolvedOptions().timeZone || '',
      ...extra
    };
    const body = JSON.stringify(payload);
    if (navigator.sendBeacon) {
      navigator.sendBeacon('/api/analytics/event', new Blob([body], { type: 'application/json' }));
    } else {
      fetch('/api/analytics/event', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
    }
  } catch { /* never block UI */ }
}

window.trackWatchClick = (appLabel, teamKey = '') => {
  trackEvent('watch_click', { appLabel, team: teamKey || APP.team });
};

function getWatchInfo(broadcastRaw, teamKey = '', competition = '', matchId = '') {
  const reg = getEffectiveWatchRegion();
  if (reg === 'IN') return getIndiaWatchInfo(broadcastRaw, teamKey, competition, matchId);
  if (reg === 'CA') return getCanadaWatchInfo(broadcastRaw, teamKey, competition, matchId);
  return getUsWatchInfo(broadcastRaw, teamKey, competition, matchId);
}

function watchPillHtml(broadcastRaw, teamKey = '', competition = '', matchId = '') {
  const info = getWatchInfo(broadcastRaw, teamKey, competition, matchId);
  if (!info) return '';
  const targetAttr = info.isApp ? '' : ' target="_blank" rel="noopener"';
  const safeLbl = esc(info.label).replace(/'/g, '&#39;');
  const safeTk = esc(teamKey || '').replace(/'/g, '&#39;');
  return `<a class="watch-pill" href="${esc(info.url)}"${targetAttr} onclick="event.stopPropagation();trackWatchClick('${safeLbl}','${safeTk}')" title="Open in ${esc(info.label)} (${esc(getEffectiveWatchRegion())})">▶ ${esc(info.label)} ↗</a>`;
}
window.watchPillHtml = watchPillHtml;
function injuryTagClass(status) {
  const s = String(status || '').toLowerCase();
  if (s.includes('out') || s.includes('injured reserve') || s === 'ir' || s.includes('suspend')) return 'tag-loss';
  if (s.includes('active') || s.includes('probable') || s.includes('healthy')) return 'tag-win';
  return 'tag-warn';
}
function fmtRel(iso) {
  if (!iso) return '';
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  const d = Math.floor(s / 86400);
  return d < 14 ? `${d}d` : new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' });
}
function fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }) +
    ' · ' + d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}
function fmtShort(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ' ' +
    d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}
function fmtSec(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
}

async function apiGet(url, force = false) {
  const full = force ? `${url}${url.includes('?') ? '&' : '?'}refresh=1` : url;
  const res = await fetch(full);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  APP.lastSync = new Date();
  updateSyncText();
  return res.json();
}

function updateSyncText() {
  const el = document.getElementById('freshnessText');
  if (!el || !APP.lastSync) return;
  const s = Math.floor((Date.now() - APP.lastSync.getTime()) / 1000);
  el.textContent = s < 15 ? 'Updated' : (s < 60 ? `${s}s ago` : `${Math.floor(s / 60)}m ago`);
}

function startCountdowns() {
  if (APP.countdownTimer) clearInterval(APP.countdownTimer);
  const tick = () => {
    document.querySelectorAll('[data-tipoff]').forEach((el) => {
      const diff = new Date(el.getAttribute('data-tipoff')).getTime() - Date.now();
      if (diff <= 0) { el.textContent = 'Starting'; return; }
      const d = Math.floor(diff / 86400000);
      const h = Math.floor((diff % 86400000) / 3600000);
      const m = Math.floor((diff % 3600000) / 60000);
      const s = Math.floor((diff % 60000) / 1000);
      el.textContent = d > 0 ? `${d}d ${h}h ${m}m` : `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    });
  };
  tick();
  APP.countdownTimer = setInterval(tick, 1000);
}

// ---------- Theme & Header ----------
let _renderedTeamSwitchSig = '';
function renderTeamSwitchPills() {
  const nav = document.getElementById('teamSwitch');
  if (!nav) return;
  const sig = APP.myTeams.join(',');
  if (_renderedTeamSwitchSig !== sig || !nav.children.length) {
    const pills = [`<button class="ts-btn ${APP.team === 'hub' ? 'active' : ''}" data-team="hub">All</button>`];
    for (const k of APP.myTeams) {
      const m = getTeamMeta(k);
      pills.push(`<button class="ts-btn ${APP.team === k ? 'active' : ''}" data-team="${esc(k)}">${esc(m.shortName || m.name || k)}</button>`);
    }
    nav.innerHTML = pills.join('');
    _renderedTeamSwitchSig = sig;
  } else {
    for (const btn of nav.children) {
      btn.classList.toggle('active', btn.dataset.team === APP.team);
    }
  }
}

function hexToSoftRgba(hex, alpha = 0.14) {
  const c = String(hex || '').replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(c)) return 'rgba(56, 189, 248, 0.14)';
  return `rgba(${parseInt(c.slice(0, 2), 16)}, ${parseInt(c.slice(2, 4), 16)}, ${parseInt(c.slice(4, 6), 16)}, ${alpha})`;
}

function syncHeader() {
  renderTeamSwitchPills();
  syncWatchRegionBtn();
  const m = getTeamMeta(APP.team);
  document.getElementById('brandName').textContent = m.name || 'SportsHub';
  const logo = document.getElementById('brandLogo');
  if (m.logo) { logo.src = m.logo; logo.classList.remove('hidden'); }
  else logo.classList.add('hidden');

  const isHub = APP.team === 'hub';
  const isCurated = CURATED_SET.has(APP.team);
  const standingsBtn = document.getElementById('tabLabelStandings');
  const statsBtn = document.getElementById('tabLabelStats');
  const capBtn = document.getElementById('tabLabelCap');

  document.getElementById('subnav').classList.remove('hidden');
  document.querySelectorAll('#subnav .sub-tab').forEach((b) => {
    const t = b.dataset.tab;
    b.classList.toggle('active', t === APP.tab);
    if (isHub) {
      b.classList.toggle('hidden', t !== 'overview' && t !== 'media');
    } else {
      b.classList.remove('hidden');
    }
  });

  if (!isHub) {
    if (standingsBtn) {
      const hasTable = m.sport !== 'cricket' || APP.team === 'srh';
      standingsBtn.textContent = (m.sport === 'soccer' || APP.team === 'srh') ? 'Table' : 'Standings';
      standingsBtn.classList.toggle('hidden', !hasTable);
    }
    statsBtn.textContent = m.statsLabel || 'Stats';
    statsBtn.classList.toggle('hidden', !isCurated && m.sport === 'cricket');
    capBtn.textContent = m.capLabel || 'Cap';
    capBtn.classList.toggle('hidden', !isCurated);
  }

  const rootStyle = document.documentElement.style;
  const accentBtn = document.getElementById('accentToggle');
  if (APP.team === 'pistons') {
    rootStyle.removeProperty('--accent');
    rootStyle.removeProperty('--accent-soft');
    document.documentElement.setAttribute('data-theme', APP.pistonsAccent);
    accentBtn.textContent = APP.pistonsAccent === 'pistons-teal' ? "Teal '96" : 'Royal';
    accentBtn.classList.remove('hidden');
  } else if (APP.team === 'lions') {
    rootStyle.removeProperty('--accent');
    rootStyle.removeProperty('--accent-soft');
    document.documentElement.setAttribute('data-theme', APP.lionsAccent);
    accentBtn.textContent = APP.lionsAccent === 'lions-honolulu' ? 'Honolulu' : 'Monochrome';
    accentBtn.classList.remove('hidden');
  } else if (isCurated || APP.team === 'hub') {
    rootStyle.removeProperty('--accent');
    rootStyle.removeProperty('--accent-soft');
    document.documentElement.setAttribute('data-theme', APP.team);
    accentBtn.classList.add('hidden');
  } else {
    document.documentElement.setAttribute('data-theme', 'hub');
    if (m.accent) {
      rootStyle.setProperty('--accent', m.accent);
      rootStyle.setProperty('--accent-soft', hexToSoftRgba(m.accent, 0.14));
    }
    accentBtn.classList.add('hidden');
  }
}

// ---------- Shared Minimalist Unstretched Charts ----------
function renderLineChart(points, metric) {
  const valid = (points || []).filter((p) => {
    if (metric === 'spread') return p.spread !== null && p.spread !== undefined;
    if (metric === 'total') return p.total !== null && p.total !== undefined;
    return p.detWinProb !== null && p.detWinProb !== undefined;
  });
  if (!valid.length) return `<div class="empty">Waiting for live line snapshots…</div>`;

  const series = valid.length === 1 ? [valid[0], { ...valid[0], label: 'Now' }] : valid;
  const vals = series.map((p) => metric === 'spread' ? Number(p.spread) : metric === 'total' ? Number(p.total) : Number(p.detWinProb));

  // Snap min/max to clean half-point (spread/total) or 5% (win prob) increments
  const step = metric === 'winProb' ? 5 : 0.5;
  let rawMin = Math.min(...vals), rawMax = Math.max(...vals);
  let min, max;
  if (rawMax - rawMin < step * 2) {
    const mid = Math.round(((rawMin + rawMax) / 2) / step) * step;
    min = mid - step * 2;
    max = mid + step * 2;
  } else {
    const pad = Math.max(step, (rawMax - rawMin) * 0.2);
    min = Math.floor((rawMin - pad) / step) * step;
    max = Math.ceil((rawMax + pad) / step) * step;
  }
  const midVal = (min + max) / 2;
  const fmtTick = (v) => {
    if (metric === 'spread') return fmtSpread(Number(v.toFixed(1)));
    if (metric === 'total') return Number(v.toFixed(1)).toString();
    return `${Math.round(v)}%`;
  };

  const pts = series.map((p, i) => {
    const xPct = (i / Math.max(1, series.length - 1)) * 100;
    const yPct = ((max - vals[i]) / Math.max(0.0001, max - min)) * 100;
    return { xPct, yPct, v: vals[i], p };
  });

  const dLine = pts.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.xPct.toFixed(2)} ${c.yPct.toFixed(2)}`).join(' ');
  const dotsHtml = pts.map((c) => {
    const tip = `${metric === 'spread' ? fmtSpread(c.v) : metric === 'total' ? c.v : `${c.v.toFixed(1)}%`} · ${c.p.label === 'Open' ? 'Open' : fmtShort(c.p.ts)}`;
    return `<span class="chart-dot" style="left:${c.xPct.toFixed(2)}%;top:${c.yPct.toFixed(2)}%;" title="${esc(tip)}"></span>`;
  }).join('');

  const startLbl = series[0].label === 'Open' ? 'Open' : fmtShort(series[0].ts);
  const endLbl = fmtShort(series[series.length - 1].ts) || 'Current';

  return `
    <div class="chart-box">
      <div class="chart-yaxis">
        <span>${esc(fmtTick(max))}</span>
        <span>${esc(fmtTick(midVal))}</span>
        <span>${esc(fmtTick(min))}</span>
      </div>
      <div class="chart-plot">
        <svg class="chart-svg-plot" viewBox="0 0 100 100" preserveAspectRatio="none">
          <line x1="0" y1="0" x2="100" y2="0" stroke="rgba(255,255,255,0.06)" vector-effect="non-scaling-stroke"/>
          <line x1="0" y1="50" x2="100" y2="50" stroke="rgba(255,255,255,0.06)" vector-effect="non-scaling-stroke"/>
          <line x1="0" y1="100" x2="100" y2="100" stroke="rgba(255,255,255,0.06)" vector-effect="non-scaling-stroke"/>
          <path d="${dLine}" fill="none" stroke="var(--accent)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
        </svg>
        ${dotsHtml}
      </div>
      <div class="chart-xaxis">
        <span>${esc(startLbl)}</span>
        <span>${esc(endLbl)}</span>
      </div>
    </div>
  `;
}

function renderSpark(points) {
  const vals = (points || []).map((p) => Number(p.prob)).filter(Number.isFinite);
  const s = vals.length >= 2 ? vals : (vals.length === 1 ? [vals[0], vals[0]] : [0, 0]);
  const W = 180, H = 32;
  let min = Math.min(...s), max = Math.max(...s);
  if (max - min < 1) { min -= 1; max += 1; }
  const coords = s.map((v, i) => `${(3 + (i / Math.max(1, s.length - 1)) * (W - 6)).toFixed(1)},${(4 + ((max - v) / (max - min)) * (H - 8)).toFixed(1)}`);
  const col = s[s.length - 1] >= s[0] ? 'var(--green)' : 'var(--red)';
  return `<svg class="spark-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><polyline fill="none" stroke="${col}" stroke-width="1.8" vector-effect="non-scaling-stroke" points="${coords.join(' ')}"/></svg>`;
}

// ---------- SHARED MEDIA (VIDEOS + PODCASTS) & BUZZ (NEWS + REDDIT + RUMORS) RENDERERS ----------
function vidSortMs(v) {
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
      else if (u === 'd' || u.startsWith('day')) mult = 86400000;
      else if (u === 'w' || u.startsWith('wk') || u.startsWith('week')) mult = 7 * 86400000;
      else if (u === 'y' || u.startsWith('yr') || u.startsWith('year')) mult = 365 * 86400000;
      return Date.now() - n * mult;
    }
  }
  const ts = new Date(v?.publishedAt || 0).getTime();
  return Number.isFinite(ts) ? ts : 0;
}

function dedupeAndSortVideos(videos) {
  return [...(videos || [])].map((v) => ({ ...v, _ms: vidSortMs(v) })).sort((a, b) => {
    const diff = b._ms - a._ms;
    if (Math.abs(diff) < 3 * 3600 * 1000 && Boolean(a.isOfficial) !== Boolean(b.isOfficial)) return a.isOfficial ? -1 : 1;
    return diff;
  });
}

function isVideoPlayableInRegion(v, region) {
  const regs = Array.isArray(v?.playableRegions) && v.playableRegions.length ? v.playableRegions : ['ALL'];
  if (regs.includes('ALL') || regs.includes(region)) return true;
  return false;
}

function officialHighlightStripHtml(teamKey, isHub) {
  const reg = getEffectiveWatchRegion();
  const meta = getTeamMeta(teamKey);
  const links = [];
  const addLink = (label, url, pkg = '') => {
    const finalUrl = pkg ? toAndroidIntent(url, pkg) : url;
    const targetAttr = (pkg && IS_ANDROID) ? '' : ' target="_blank" rel="noopener"';
    links.push(`<a class="watch-pill" href="${esc(finalUrl)}"${targetAttr} onclick="event.stopPropagation();trackWatchClick('${esc(label)}','${esc(teamKey)}')">▶ ${esc(label)} ↗</a>`);
  };

  if (isHub) {
    const hasIpl = APP.myTeams.some((k) => k === 'srh' || getTeamMeta(k)?.league === 'ipl');
    const hasInd = APP.myTeams.includes('india');
    if (hasIpl) addLink('IPLT20.com', 'https://www.iplt20.com/videos/highlights');
    if (hasInd) addLink('BCCI.tv', 'https://www.bcci.tv/international/men/videos');
    if (reg === 'IN') {
      addLink('JioHotstar', 'https://www.hotstar.com/in/sports', 'in.startv.hotstar');
      addLink('SonyLIV', 'https://www.sonyliv.com/custompage/sports-2245', 'com.sonyliv');
    } else if (reg === 'CA') {
      addLink('Sportsnet+', 'https://watch.sportsnet.ca/', 'com.rogers.sportsnet.sportsnet');
      addLink('TSN+', 'https://www.tsn.ca/live', 'ca.tsn.mobile.android');
      addLink('DAZN', 'https://www.dazn.com/en-CA/home', 'com.dazn');
    }
  } else if (teamKey === 'srh' || meta?.league === 'ipl') {
    const iplSlug = teamKey === 'srh'
      ? 'sunrisers-hyderabad'
      : String(meta?.fullName || meta?.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    addLink('IPLT20.com Highlights', iplSlug ? `https://www.iplt20.com/teams/${iplSlug}/videos` : 'https://www.iplt20.com/videos/highlights');
    if (reg === 'IN') addLink('JioHotstar', 'https://www.hotstar.com/in/sports/cricket', 'in.startv.hotstar');
    if (reg === 'CA') addLink('Willow TV', IS_IOS ? 'https://www.willow.tv/' : 'https://cricket.willow.tv/canada/', 'tv.willow');
  } else if (teamKey === 'india') {
    addLink('BCCI.tv Highlights', 'https://www.bcci.tv/international/men/videos');
    if (reg === 'IN') {
      addLink('JioHotstar', 'https://www.hotstar.com/in/sports/cricket', 'in.startv.hotstar');
      addLink('SonyLIV', 'https://www.sonyliv.com/custompage/sports-2245', 'com.sonyliv');
    } else if (reg === 'CA') {
      addLink('Willow TV', IS_IOS ? 'https://www.willow.tv/' : 'https://cricket.willow.tv/canada/', 'tv.willow');
    }
  } else if ((teamKey === 'manutd' || meta?.sport === 'soccer') && reg === 'IN') {
    if (meta?.league === 'esp.1' || meta?.league === 'fra.1') {
      addLink('FanCode Highlights', 'https://www.fancode.com/football', 'com.dream11sportsguru');
    } else if (meta?.league === 'ger.1') {
      addLink('SonyLIV Highlights', 'https://www.sonyliv.com/custompage/sports-2245', 'com.sonyliv');
    } else if (meta?.league === 'ita.1') {
      addLink('DAZN Highlights', 'https://www.dazn.com/en-IN/home', 'com.dazn');
    } else {
      addLink('JioHotstar EPL Highlights', 'https://www.hotstar.com/in/sports/football', 'in.startv.hotstar');
    }
  } else if ((teamKey === 'manutd' || meta?.sport === 'soccer') && reg === 'CA') {
    if (meta?.league === 'esp.1') {
      addLink('TSN+ La Liga', 'https://www.tsn.ca/live', 'ca.tsn.mobile.android');
    } else if (meta?.league === 'ger.1') {
      addLink('DAZN Bundesliga', 'https://www.dazn.com/en-CA/home', 'com.dazn');
    } else if (meta?.league === 'fra.1') {
      addLink('beIN Sports Canada', 'https://www.beinsports.com/en-ca');
    } else {
      addLink('Fubo Canada', 'https://www.fubo.tv/app', 'tv.fubo.mobile');
      addLink('DAZN UCL', 'https://www.dazn.com/en-CA/home', 'com.dazn');
    }
  }

  if (!links.length) return '';
  return `<div class="official-hl-strip"><span class="official-hl-label">Official Portals</span>${links.join('')}</div>`;
}

const CLIENT_TALK_CH_RE = /\b(united stand|stretford paddock|talk of the devils|the athletic|tifo|statman dave|goldbridge|the overlap|cricbuzz|espncricinfo|pistons digest|warriors digest|locked on|woodward sports|pride of detroit|95\.7|knbr|first take|get up|pat mcafee|sports tak|crictracker)\b/i;
const CLIENT_NON_MATCH_RE = /(\?|\b(matchday\s+live|countdown\s+to\s+kickoff|reaction|fancam|press\s+conference|post[\s-]?match|post[\s-]?game|pre[\s-]?match|pre[\s-]?game|preview|review|tactics|tactical|analysis|breakdown|podcast|debate|discusses|reflects|interview|welcomes|introduce|introduces|player\s+of\s+the\s+match|man\s+of\s+the\s+match|national\s+anthem|anthem|behind\s+the\s+scenes|inside\s+training|locker\s+room|mic'?d\s+up|blind\s+ranking|ranking|auction|draft|trade\s+rum|injury\s+update|back[\s-]to[\s-]back|end\s+the\s+year|best\s+of\s+20\d\d|curse|story\s+of|looks\s+ahead|speaks|says|explains|reacts|arriving\s+at)\b)/i;
const CLIENT_FULL_MATCH_RE = /\b(full\s+game\s+highlights|extended\s+highlights|game\s+highlights|match\s+highlights|premier\s+league\s+highlights|nba\s+highlights|nfl\s+highlights|ipl\s+highlights|t20i?\s+highlights|odi\s+highlights|test\s+highlights|week\s+\d+\s+highlights|condensed\s+game|all\s+goals|game\s+recap|match\s+recap|mini[\s-]?match)\b/i;
const CLIENT_MATCHUP_RE = /\b(vs\.?|v\.?|@)\b|\b\d{1,3}\s*[-–]\s*\d{1,3}\b/i;

function strictVideoCatClient(v) {
  const title = String(v?.title || '');
  const ch = String(v?.channel || '');
  if (CLIENT_TALK_CH_RE.test(ch) || CLIENT_NON_MATCH_RE.test(title)) return 'analysis';
  if (CLIENT_FULL_MATCH_RE.test(title)) return 'match';
  if (v?.category === 'player') return 'player';
  if (CLIENT_MATCHUP_RE.test(title) && /\b(highlights?|goals?|recap|summary)\b/i.test(title)) return 'match';
  return v?.category === 'match' ? 'analysis' : (v?.category || 'analysis');
}

function renderSharedMedia(vidsData, podsData, teamKey, opts = {}) {
  const isHub = Boolean(opts.isHub);
  const podCachePrefix = opts.podCachePrefix || teamKey;
  const mode = APP.ui.mediaMode;
  const players = (!isHub && vidsData?.playerFilters) ? vidsData.playerFilters.slice(0, 10) : [];

  const playerSelectHtml = (mode === 'videos' && players.length) ? `
    <select class="vid-select" aria-label="Filter by player" onchange="setVideoPlayer(this.value)">
      <option value="" ${APP.ui.videoPlayer === '' ? 'selected' : ''}>All Players</option>
      ${players.map((pl) => `<option value="${esc(pl)}" ${APP.ui.videoPlayer === pl ? 'selected' : ''}>${esc(pl)}</option>`).join('')}
    </select>
  ` : '';

  const toolbar = `
    <div class="vid-toolbar">
      <div class="seg-bar">
        <button class="seg-btn ${mode === 'videos' ? 'active' : ''}" onclick="setMediaMode('videos')">Highlights</button>
        <button class="seg-btn ${mode === 'podcasts' ? 'active' : ''}" onclick="setMediaMode('podcasts')">Podcasts</button>
      </div>
      ${playerSelectHtml}
    </div>
  `;

  const hubTeamFilter = (isHub && (APP.ui.hubVideoTeam === 'all' || APP.myTeams.includes(APP.ui.hubVideoTeam)))
    ? APP.ui.hubVideoTeam
    : 'all';
  const hubTeamStrip = isHub ? `
    <div class="vid-filter-row">
      <button class="seg-btn ${hubTeamFilter === 'all' ? 'active' : ''}" onclick="setHubVideoTeam('all')">All Teams</button>
      ${APP.myTeams.map((k) => {
        const m = getTeamMeta(k);
        return `<button class="seg-btn ${hubTeamFilter === k ? 'active' : ''}" onclick="setHubVideoTeam('${esc(k)}')">${esc(m.shortName || m.name || k)}</button>`;
      }).join('')}
    </div>
  ` : '';

  if (mode === 'videos') {
    if (!vidsData) return `<div class="panel">${toolbar}${hubTeamStrip}<div class="skel-msg">Loading latest highlights…</div></div>`;
    const activeReg = getEffectiveWatchRegion();
    const baseMatched = (vidsData.videos || []).map((v) => ({ ...v, category: strictVideoCatClient(v) })).filter((v) => {
      if (isHub && hubTeamFilter !== 'all' && v.teamKey !== hubTeamFilter) return false;
      if (APP.ui.videoCat !== 'all' && v.category !== APP.ui.videoCat) return false;
      if (!isHub && APP.ui.videoPlayer && !`${v.title} ${(v.players || []).join(' ')}`.toLowerCase().includes(APP.ui.videoPlayer.toLowerCase().split(' ').pop())) return false;
      return true;
    });
    const regionMatched = baseMatched.filter((v) => isVideoPlayableInRegion(v, activeReg));
    const list = dedupeAndSortVideos(regionMatched.length ? regionMatched : baseMatched);
    APP.videoPlaylist = list;
    const featured = list[0] || null;
    const queue = list.slice(1);

    const catRow = `
      <div class="vid-filter-row">
        <button class="seg-btn ${APP.ui.videoCat === 'all' ? 'active' : ''}" onclick="setVideoCat('all')">All</button>
        <button class="seg-btn ${APP.ui.videoCat === 'match' ? 'active' : ''}" onclick="setVideoCat('match')">Match</button>
        <button class="seg-btn ${APP.ui.videoCat === 'player' ? 'active' : ''}" onclick="setVideoCat('player')">Player</button>
        <button class="seg-btn ${APP.ui.videoCat === 'analysis' ? 'active' : ''}" onclick="setVideoCat('analysis')">Talk &amp; Clips</button>
      </div>
    `;

    const officialStrip = officialHighlightStripHtml(isHub && hubTeamFilter !== 'all' ? hubTeamFilter : teamKey, isHub && hubTeamFilter === 'all');

    const featuredHtml = featured ? `
      <div class="vid-hero" onclick="openVideoAt(0)">
        <div class="vid-thumb">
          <img src="${esc(featured.thumbnail)}" alt="" />
          ${featured.externalOnly ? `<span class="vid-ext-badge">${esc(featured.sourceBadge || featured.channel)} ↗</span>` : ''}
          <span class="vid-play-badge" aria-hidden="true">▶</span>
          ${featured.duration ? `<span class="vid-dur">${esc(featured.duration)}</span>` : ''}
        </div>
        <div class="vid-hero-body">
          <div class="vid-hero-tags">
            <span class="tag tag-accent">Latest</span>
            ${featured.teamLabel ? `<span class="tag">${esc(featured.teamLabel)}</span>` : ''}
            ${featured.externalOnly ? `<span class="tag">${esc(featured.sourceBadge || 'Official')}</span>` : ''}
            ${featured.category && featured.category !== 'match' ? `<span class="tag">${esc(featured.category)}</span>` : ''}
          </div>
          <div class="vid-hero-title">${esc(featured.title)}</div>
          <div class="vid-hero-meta">
            <span>${esc(featured.channel)}</span>
            <span>·</span>
            <span>${esc(featured.publishedLabel || fmtRel(featured.publishedAt))}</span>
            ${featured.views ? `<span>·</span><span>${esc(featured.views)}</span>` : ''}
          </div>
        </div>
      </div>
    ` : '';

    const queueHtml = queue.length ? `
      <div class="vid-list">
        ${queue.map((v, i) => `
          <div class="vid-row" onclick="openVideoAt(${i + 1})">
            <div class="vid-row-thumb">
              <img src="${esc(v.thumbnail)}" alt="" loading="lazy"/>
              ${v.externalOnly ? `<span class="vid-ext-badge">${esc(v.sourceBadge || 'OFF')}</span>` : ''}
              ${v.duration ? `<span class="vid-dur">${esc(v.duration)}</span>` : ''}
            </div>
            <div class="vid-row-info">
              <div class="vid-row-title">${esc(v.title)}</div>
              <div class="vid-row-meta">
                ${v.teamLabel ? `<span class="tag">${esc(v.teamLabel)}</span>` : ''}
                <span>${esc(v.channel)}</span>
                <span>·</span>
                <span>${esc(v.publishedLabel || fmtRel(v.publishedAt))}</span>
              </div>
            </div>
          </div>
        `).join('')}
      </div>
    ` : '';

    return `
      <div class="panel">
        ${toolbar}
        ${hubTeamStrip}
        ${catRow}
        ${officialStrip}
        ${featured ? `${featuredHtml}${queueHtml}` : '<div class="empty">No highlights matching this filter.</div>'}
      </div>
    `;
  }

  // Podcasts
  if (!podsData) return `<div class="panel">${toolbar}${hubTeamStrip}<div class="skel-msg">Loading latest podcast episodes…</div></div>`;
  const rawTeamEps = podsData.pistonsEpisodes || podsData.teamEpisodes || [];
  const rawNatEps = podsData.nationalMentions || [];
  const teamEps = rawTeamEps.map((ep, origIdx) => ({ ep, origIdx }))
    .filter(({ ep }) => !isHub || hubTeamFilter === 'all' || ep.teamKey === hubTeamFilter);
  const natEps = rawNatEps.map((ep, origIdx) => ({ ep, origIdx }))
    .filter(({ ep }) => !isHub || hubTeamFilter === 'all' || ep.teamKey === hubTeamFilter);

  const renderPodList = (entries, kind) => entries.map(({ ep, origIdx }) => `
    <div class="pod-row">
      ${ep.artwork ? `<img class="pod-art" src="${esc(ep.artwork)}" alt="" loading="lazy"/>` : ''}
      <div class="row-main">
        <div class="row-sub" style="margin:0 0 2px;">${ep.teamLabel ? `<span class="tag">${esc(ep.teamLabel)}</span>` : ''}<span class="accent">${esc(ep.showName)}</span><span>${esc(fmtRel(ep.pubDate))}</span>${ep.duration ? `<span>${esc(ep.duration)}</span>` : ''}</div>
        <div class="row-title">${esc(ep.title)}</div>
        ${(ep.segments || []).length ? `
          <div class="ts-chips">
            ${ep.segments.map((seg) => `<button class="ts-chip" onclick="playPod('${esc(podCachePrefix)}','${kind}',${origIdx},${seg.seconds})">▶ ${esc(seg.timestamp)} · ${esc(seg.label.slice(0, 56))}</button>`).join('')}
            ${ep.link ? `<a class="quiet-btn" href="${esc(ep.link)}" target="_blank" rel="noopener">Open ↗</a>` : ''}
          </div>
        ` : `
          <div style="display:flex;gap:8px;margin-top:7px;flex-wrap:wrap;">
            ${ep.audioUrl ? `<button class="quiet-btn" onclick="playPod('${esc(podCachePrefix)}','${kind}',${origIdx},0)">▶ Play</button>` : ''}
            ${ep.link ? `<a class="quiet-btn" href="${esc(ep.link)}" target="_blank" rel="noopener">Open ↗</a>` : ''}
          </div>
        `}
      </div>
    </div>
  `).join('') || '<div class="empty">No recent episodes found.</div>';

  return `
    <div class="stack">
      <div class="panel">${toolbar}${hubTeamStrip}
        <div class="grid-2">
          <div>
            <div class="panel-title" style="margin-bottom:8px;">Team &amp; Dedicated Shows</div>
            ${renderPodList(teamEps.slice(0, 12), 'team')}
          </div>
          <div>
            <div class="panel-title" style="margin-bottom:8px;">National Mentions &amp; Timestamps</div>
            ${renderPodList(natEps.slice(0, 12), 'national')}
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderSharedBuzz(newsData, socialsData, subredditLabel) {
  const mode = APP.ui.buzzMode;
  const wireCount = socialsData?.beatWire?.length || 0;
  const header = `
    <div class="panel-head">
      <div class="seg-bar">
        <button class="seg-btn ${mode === 'news' ? 'active' : ''}" onclick="setBuzzMode('news')">Beat News</button>
        <button class="seg-btn ${mode === 'wire' ? 'active' : ''}" onclick="setBuzzMode('wire')">Journalists${wireCount ? ` <span class="mono dim" style="font-size:0.7rem;">${wireCount}</span>` : ''}</button>
        <button class="seg-btn ${mode === 'reddit' ? 'active' : ''}" onclick="setBuzzMode('reddit')">${esc(subredditLabel)}</button>
        <button class="seg-btn ${mode === 'rumors' ? 'active' : ''}" onclick="setBuzzMode('rumors')">Trade &amp; Rumors</button>
      </div>
      ${mode === 'news' ? `<input class="input-minimal" type="search" placeholder="Filter headlines…" value="${esc(APP.ui.search)}" oninput="setSearch(this.value)"/>` : ''}
    </div>
  `;

  let body = '';
  if (mode === 'news') {
    if (!newsData) body = `<div class="skel-msg">Loading beat headlines…</div>`;
    else {
      const q = APP.ui.search.toLowerCase();
      const items = (newsData.articles || []).filter((a) => !q || `${a.title} ${a.source}`.toLowerCase().includes(q));
      body = `<div class="list-rows">${items.slice(0, 25).map((a) => `
        <a class="row-item clickable" href="${esc(a.link)}" target="_blank" rel="noopener">
          <div class="row-main">
            <span class="row-title">${esc(a.title)}</span>
            <div class="row-sub"><span>${esc(a.source)}</span><span>·</span><span>${esc(fmtRel(a.pubDate))}</span></div>
          </div>
          <span class="dim">↗</span>
        </a>
      `).join('') || '<div class="empty">No headlines found.</div>'}</div>`;
    }
  } else if (mode === 'wire') {
    if (!socialsData) body = `<div class="skel-msg">Loading journalist posts…</div>`;
    else {
      const posts = socialsData.beatWire || [];
      body = `<div class="list-rows">${posts.map((p) => {
        const initials = String(p.authorName || '?').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
        const avatarHtml = p.avatar
          ? `<img class="wire-avatar" src="${esc(p.avatar)}" alt="" loading="lazy"/>`
          : `<span class="wire-avatar wire-avatar-fallback">${esc(initials)}</span>`;
        const stats = [
          p.likes ? `♥ ${p.likes}` : '',
          p.reposts ? `↻ ${p.reposts}` : '',
          p.replies ? `💬 ${p.replies}` : ''
        ].filter(Boolean).join(' · ');
        return `
          <a class="wire-card" href="${esc(p.url)}" target="_blank" rel="noopener">
            <div class="wire-head">
              <div class="wire-author">
                ${avatarHtml}
                <div style="min-width:0;">
                  <div class="wire-name">${esc(p.authorName)} <span class="tag" style="margin-left:4px;">${esc(p.outlet)}</span></div>
                  <div class="wire-meta">${esc(p.handle)} · ${esc(fmtRel(p.createdAt))}</div>
                </div>
              </div>
              <span class="dim" style="font-size:0.78rem;">↗</span>
            </div>
            <div class="wire-text">${esc(p.text)}</div>
            ${p.embedTitle ? `<div class="wire-embed">🔗 ${esc(p.embedTitle)}</div>` : ''}
            ${stats ? `<div class="wire-stats mono">${esc(stats)}</div>` : ''}
          </a>
        `;
      }).join('') || '<div class="empty">No recent journalist posts right now.</div>'}</div>`;
    }
  } else if (mode === 'reddit') {
    if (!socialsData) body = `<div class="skel-msg">Loading community posts…</div>`;
    else {
      const cat = APP.ui.redditCat;
      const posts = (socialsData.reddit || []).filter((p) => cat === 'all' || p.category === cat);
      body = `
        <div class="seg-bar" style="margin-bottom:12px;">
          <button class="seg-btn ${cat === 'all' ? 'active' : ''}" onclick="setRedditCat('all')">Hot</button>
          <button class="seg-btn ${cat === 'meme' ? 'active' : ''}" onclick="setRedditCat('meme')">Memes</button>
          <button class="seg-btn ${cat === 'trade' ? 'active' : ''}" onclick="setRedditCat('trade')">Trade / Squad</button>
          <button class="seg-btn ${cat === 'gamethread' ? 'active' : ''}" onclick="setRedditCat('gamethread')">Match Threads</button>
        </div>
        <div class="list-rows">${posts.slice(0, 22).map((p) => `
          <a class="row-item clickable" href="${esc(p.url)}" target="_blank" rel="noopener">
            <div class="row-main">
              <span class="row-title">${esc(p.title)}</span>
              <div class="row-sub">
                ${p.flair ? `<span class="tag">${esc(p.flair)}</span>` : ''}
                ${p.score !== null ? `<span class="mono">▲ ${p.score}</span>` : ''}
                ${p.comments !== null ? `<span class="mono">${p.comments} comments</span>` : ''}
                <span>${esc(fmtRel(p.createdAt))}</span>
              </div>
            </div>
          </a>
        `).join('') || '<div class="empty">No posts in this category.</div>'}</div>
      `;
    }
  } else {
    if (!socialsData) body = `<div class="skel-msg">Loading trade &amp; roster wire…</div>`;
    else {
      const rumors = socialsData.tradeRumors || [];
      body = `<div class="list-rows">${rumors.map((r) => `
        <a class="row-item clickable" href="${esc(r.link)}" target="_blank" rel="noopener">
          <div class="row-main">
            <span class="row-title">${esc(r.title)}</span>
            <div class="row-sub"><span>${esc(r.source)}</span><span>·</span><span>${esc(fmtRel(r.pubDate))}</span></div>
          </div>
          <span class="dim">↗</span>
        </a>
      `).join('') || '<div class="empty">No rumors right now.</div>'}</div>`;
    }
  }

  const reps = (socialsData?.beatDirectory || newsData?.reporters || []);
  const repStrip = reps.length ? `
    <div style="margin-top:18px;padding-top:14px;border-top:1px solid var(--border);display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:0.76rem;">
      <span class="dim">Beat writers:</span>
      ${reps.map((r) => `<a class="quiet-btn" href="${esc(r.x)}" target="_blank" rel="noopener">${esc(r.name)} · ${esc(r.outlet)}</a>`).join('')}
    </div>
  ` : '';

  return `<div class="panel">${header}${body}${repStrip}</div>`;
}

// ---------- SHARED MARKETS RENDERER ----------
function renderSharedMarkets(mData, teamLabel, emptyLabel) {
  if (!mData) return `<div class="skel-msg" style="height:240px">Loading sportsbook lines &amp; prediction markets…</div>`;
  const games = mData.games || [];
  const futures = mData.futures || [];
  let gameBlock = '';

  if (games.length) {
    if (!APP.ui.marketGameId || !games.some((g) => String(g.gameId) === String(APP.ui.marketGameId))) {
      const defaultGame =
        games.find((g) => g.status === 'in' && g.latest) ||
        games.find((g) => g.status !== 'post' && g.latest) ||
        games.find((g) => g.status !== 'post') ||
        games.find((g) => g.latest) ||
        games[0];
      APP.ui.marketGameId = defaultGame.gameId;
    }
    const active = games.find((g) => String(g.gameId) === String(APP.ui.marketGameId)) || games[0];
    gameBlock = `
      <div class="panel">
        <div class="panel-head">
          <div><div class="panel-title">${esc(teamLabel)} Line Movement</div><div class="panel-sub">Tracked sportsbook progression over time</div></div>
          <div class="seg-bar">
            ${games.map((g) => `<button class="seg-btn ${String(g.gameId) === String(active.gameId) ? 'active' : ''}" onclick="setMarketGame('${esc(g.gameId)}')">${esc(g.matchup)}${g.status === 'post' ? ' · Final' : ''}</button>`).join('')}
          </div>
        </div>
        <div class="metrics-row" style="margin-bottom:18px;">
          <div class="metric"><div class="metric-label">Spread</div><div class="metric-val accent">${active.latest ? fmtSpread(active.latest.spread) : '—'}</div><div class="metric-sub">Open ${active.opening ? fmtSpread(active.opening.spread) : '—'}</div></div>
          <div class="metric"><div class="metric-label">Total</div><div class="metric-val">${active.latest?.total ?? '—'}</div><div class="metric-sub">Open ${active.opening?.total ?? '—'}</div></div>
          <div class="metric"><div class="metric-label">Moneyline</div><div class="metric-val">${active.latest ? fmtMl(active.latest.detMl) : '—'}</div><div class="metric-sub">${esc(fmtProvider(active.provider))}</div></div>
          <div class="metric"><div class="metric-label">Win Prob</div><div class="metric-val pos-val">${active.latest?.detWinProb ? `${active.latest.detWinProb}%` : '—'}</div><div class="metric-sub">${active.polymarket ? `Polymarket ${active.polymarket.latestProb}%` : `${(active.points || []).length} snapshots`}</div></div>
        </div>
        <div class="seg-bar" style="margin-bottom:12px;">
          <button class="seg-btn ${APP.ui.marketMetric === 'spread' ? 'active' : ''}" onclick="setMarketMetric('spread')">Spread</button>
          <button class="seg-btn ${APP.ui.marketMetric === 'total' ? 'active' : ''}" onclick="setMarketMetric('total')">Total</button>
          <button class="seg-btn ${APP.ui.marketMetric === 'winProb' ? 'active' : ''}" onclick="setMarketMetric('winProb')">Win Prob %</button>
        </div>
        ${renderLineChart(active.points || [], APP.ui.marketMetric)}
      </div>
    `;
  }

  const futuresBlock = `
    <div class="panel">
      <div class="panel-head">
        <div><div class="panel-title">Prediction Markets &amp; Futures</div><div class="panel-sub">Live Polymarket probabilities tracked over time</div></div>
      </div>
      ${futures.length ? `
        <div class="grid-3">
          ${futures.map((f) => `
            <a class="panel" href="${esc(f.url)}" target="_blank" rel="noopener" style="padding:14px 16px;background:var(--surface-subtle);display:flex;flex-direction:column;gap:6px;">
              <div style="display:flex;justify-content:space-between;align-items:center;"><span class="tag">${esc(f.category)}</span>${f.change24h !== null && f.change24h !== undefined ? `<span class="mono ${f.change24h >= 0 ? 'pos-val' : 'neg-val'}" style="font-size:0.74rem;">${f.change24h >= 0 ? '+' : ''}${f.change24h.toFixed(1)}%</span>` : ''}</div>
              <div style="font-weight:500;font-size:0.83rem;line-height:1.35;">${esc(f.title)}</div>
              <div style="display:flex;justify-content:space-between;align-items:baseline;">
                <span class="mono accent" style="font-size:1.35rem;font-weight:600;">${f.latestProb}%</span>
                <span class="dim mono" style="font-size:0.72rem;">${f.volume > 0 ? `Vol ${fmtMoney(f.volume)}` : 'Live'}</span>
              </div>
              ${renderSpark(f.points)}
            </a>
          `).join('')}
        </div>
      ` : `<div class="empty">${esc(emptyLabel || 'No active prediction markets right now.')}</div>`}
    </div>
  `;

  return `<div class="stack">${gameBlock}${futuresBlock}</div>`;
}

// ---------- VIEW 1: ALL TEAMS HUB ----------
function renderHub() {
  const hd = APP.cache[getHubCacheKey()];
  const keys = APP.myTeams;
  if (!hd) return `<div class="stack"><div class="hub-grid">${'<div class="skel"></div>'.repeat(Math.min(8, keys.length || 5))}</div><div class="grid-2"><div class="skel" style="height:240px"></div><div class="skel" style="height:240px"></div></div></div>`;

  const cards = keys.map((k) => {
    const t = hd.teams?.[k];
    if (!t) return '';
    const live = t.liveMatch;
    const next = t.nextMatch;
    const nextLbl = live
      ? `<span class="tag tag-live">LIVE</span> ${esc(live.scoreText || `${live.away?.abbr} ${live.away?.score}–${live.home?.score} ${live.home?.abbr}`)}`
      : (next ? esc(next.matchLabel || `${next.isHome ? 'vs' : '@'} ${next.opponent?.shortName || next.opponent?.name || ''}`) : 'Schedule TBA');
    const timeHtml = live
      ? `<div class="hub-card-time mono">${esc(live.statusDetail || '')}</div>`
      : (next?.date ? `<div class="hub-card-time mono" data-tipoff="${esc(next.date)}"></div>` : '');
    const logoHtml = t.logo
      ? crestHtml(t.logo, 'sm')
      : `<span class="opp-emblem" style="width:28px;height:28px;font-size:0.7rem;">${esc((t.shortName || k).slice(0, 3).toUpperCase())}</span>`;
    return `
      <div class="hub-card" onclick="goTeam('${esc(k)}')">
        <div class="hub-card-top">
          ${logoHtml}
          <div>
            <div class="hub-card-name">${esc(t.shortName || t.name)}</div>
            <div class="hub-card-rec">${esc(t.record || t.sport)}</div>
          </div>
        </div>
        <div class="hub-card-next">
          <div>${nextLbl}</div>
          ${timeHtml}
        </div>
      </div>
    `;
  }).join('');

  const schedMode = APP.ui.hubSchedMode || 'recent';
  const recentList = hd.recentResults || [];
  const upcomingList = hd.calendar || [];
  const hasLiveNow = recentList.some((r) => r.isLive) || upcomingList.some((e) => e.isLive);
  const fullSchedList = (schedMode === 'recent' ? recentList : upcomingList).slice(0, 14);
  const liveCount = fullSchedList.filter((e) => e.isLive).length;
  const collapsedLimit = Math.max(5, liveCount);
  const isExpanded = Boolean(APP.ui.hubSchedExpanded);
  const visibleSched = isExpanded ? fullSchedList : fullSchedList.slice(0, collapsedLimit);
  const hiddenCount = Math.max(0, fullSchedList.length - visibleSched.length);

  const recentHighlightPillHtml = (ev) => {
    if (ev.isLive) return '';
    const reg = getEffectiveWatchRegion();
    const meta = getTeamMeta(ev.teamKey);
    if (ev.teamKey === 'srh' || meta?.league === 'ipl') {
      const url = reg === 'IN' ? toAndroidIntent('https://www.hotstar.com/in/sports/cricket', 'in.startv.hotstar') : 'https://www.iplt20.com/videos/highlights';
      const lbl = reg === 'IN' ? 'JioHotstar Highlights' : 'IPLT20 Highlights';
      const tgt = (reg === 'IN' && IS_ANDROID) ? '' : ' target="_blank" rel="noopener"';
      return `<a class="hl-mini-pill" href="${esc(url)}"${tgt} onclick="event.stopPropagation();trackWatchClick('${esc(lbl)}','${esc(ev.teamKey)}')">▶ ${esc(lbl)} ↗</a>`;
    }
    if (ev.teamKey === 'india') {
      const url = reg === 'IN' ? toAndroidIntent('https://www.hotstar.com/in/sports/cricket', 'in.startv.hotstar') : 'https://www.bcci.tv/international/men/videos';
      const lbl = reg === 'IN' ? 'JioHotstar Highlights' : 'BCCI.tv Highlights';
      const tgt = (reg === 'IN' && IS_ANDROID) ? '' : ' target="_blank" rel="noopener"';
      return `<a class="hl-mini-pill" href="${esc(url)}"${tgt} onclick="event.stopPropagation();trackWatchClick('${esc(lbl)}','${esc(ev.teamKey)}')">▶ ${esc(lbl)} ↗</a>`;
    }
    if ((ev.teamKey === 'manutd' || meta?.sport === 'soccer') && reg === 'IN') {
      const url = toAndroidIntent('https://www.hotstar.com/in/sports/football', 'in.startv.hotstar');
      const tgt = IS_ANDROID ? '' : ' target="_blank" rel="noopener"';
      return `<a class="hl-mini-pill" href="${esc(url)}"${tgt} onclick="event.stopPropagation();trackWatchClick('JioHotstar Highlights','${esc(ev.teamKey)}')">▶ JioHotstar Highlights ↗</a>`;
    }
    return `<button class="hl-mini-pill" onclick="event.stopPropagation();openTeamVideos('${esc(ev.teamKey)}')">▶ Highlights</button>`;
  };

  const schedRowsHtml = schedMode === 'recent'
    ? (visibleSched.map((ev) => {
        const tagCls = ev.isLive ? 'tag-live' : (ev.outcome === 'W' ? 'tag-win' : ev.outcome === 'L' ? 'tag-loss' : '');
        const clickFn = ev.boxSport && ev.gameId
          ? `openBox('${esc(ev.gameId)}','${esc(ev.boxSport)}'${ev.leagueSlug ? `,'${esc(ev.leagueSlug)}'` : ''})`
          : `goTeam('${esc(ev.teamKey)}')`;
        const dateLbl = ev.date ? new Date(ev.date).toLocaleDateString([], { month: 'short', day: 'numeric' }) : '';
        const scoreParts = ev.boxSport === 'cricket' && String(ev.scoreText || '').includes(' · ')
          ? String(ev.scoreText).split(' · ')
          : null;
        const scoreHtml = scoreParts
          ? scoreParts.map((p, idx) => `<div class="mono ${ev.isLive ? 'neg-val' : (idx === 1 ? 'muted' : '')}" style="font-size:0.74rem;font-weight:${idx === 0 ? '600' : '500'};line-height:1.3;">${esc(p)}</div>`).join('')
          : `<div class="mono ${ev.isLive ? 'neg-val' : ''}" style="font-size:0.82rem;font-weight:600;">${esc(ev.scoreText)}</div>`;
        return `
          <div class="row-item clickable" onclick="${clickFn}">
            <div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1;">
              <span class="tag ${tagCls}">${esc(ev.outcome)}</span>
              <div class="row-main">
                <div class="row-title">${esc(ev.title)}</div>
                <div class="row-sub">${esc(ev.teamName)} · ${esc(ev.sub)}</div>
                ${ev.isLive ? `<div style="margin-top:6px;">${watchPillHtml(ev.broadcast, ev.teamKey, ev.competition || ev.sub || ev.sport, ev.gameId)}</div>` : recentHighlightPillHtml(ev)}
              </div>
            </div>
            <div style="text-align:right;flex-shrink:0;">
              ${scoreHtml}
              <div class="dim" style="font-size:0.7rem;">${esc(ev.isLive ? 'Live' : dateLbl)}</div>
            </div>
          </div>
        `;
      }).join('') || '<div class="empty">No recent results loaded yet.</div>')
    : (visibleSched.map((ev) => {
        const clickFn = ev.boxSport && ev.gameId
          ? `openBox('${esc(ev.gameId)}','${esc(ev.boxSport)}'${ev.leagueSlug ? `,'${esc(ev.leagueSlug)}'` : ''})`
          : (ev.teamKey === 'pistons' || ev.teamKey === 'warriors') && ev.gameId ? `openBox('${esc(ev.gameId)}','nba')`
          : (ev.teamKey === 'lions' || ev.teamKey === 'niners') && ev.gameId ? `openBox('${esc(ev.gameId)}','nfl')`
          : `goTeam('${esc(ev.teamKey)}')`;
        return `
        <div class="row-item clickable" onclick="${clickFn}">
          <div class="row-main">
            <div class="row-title">${esc(ev.title)}</div>
            <div class="row-sub">${esc(ev.teamName)}${ev.sub ? ` · ${esc(ev.sub)}` : ''}</div>
            <div style="margin-top:6px;">${watchPillHtml(ev.broadcast, ev.teamKey, ev.competition || ev.sub || ev.sport, ev.gameId)}</div>
          </div>
          <div style="text-align:right;flex-shrink:0;">
            ${ev.isLive ? '<span class="tag tag-live">LIVE</span>' : `<div class="mono accent" style="font-size:0.78rem;" data-tipoff="${esc(ev.date)}"></div><div class="dim" style="font-size:0.7rem;">${esc(fmtShort(ev.date))}</div>`}
          </div>
        </div>
      `;
      }).join('') || '<div class="empty">No upcoming games.</div>');

  const schedExpandBtnHtml = fullSchedList.length > collapsedLimit
    ? `<button class="quiet-btn" style="width:100%;margin-top:10px;padding:8px 12px;" onclick="toggleHubSchedExpand()">${isExpanded ? 'Show fewer matches ↑' : `Show ${hiddenCount} more ${hiddenCount === 1 ? 'match' : 'matches'} ↓`}</button>`
    : '';

  const f = APP.ui.hubNewsFilter;
  const newsFilterValid = f === 'all' || keys.includes(f);
  const activeFilter = newsFilterValid ? f : 'all';
  const news = (hd.news || []).filter((a) => activeFilter === 'all' || a.teamKey === activeFilter);
  const filterPills = [['all', 'All'], ...keys.map((k) => [k, hd.teams?.[k]?.shortName || getTeamMeta(k).shortName || k])];

  return `
    <div class="stack">
      <div class="hub-grid">${cards}</div>

      <div class="grid-2">
        <div class="panel">
          <div class="panel-head">
            <div class="panel-title">Matches</div>
            <div class="seg-bar">
              <button class="seg-btn ${schedMode === 'recent' ? 'active' : ''}" onclick="setHubSched('recent')">${hasLiveNow ? 'Live &amp; Recent' : 'Recent'}</button>
              <button class="seg-btn ${schedMode === 'upcoming' ? 'active' : ''}" onclick="setHubSched('upcoming')">Upcoming</button>
            </div>
          </div>
          <div class="list-rows">${schedRowsHtml}</div>
          ${schedExpandBtnHtml}
        </div>

        <div class="panel">
          <div class="panel-head">
            <div class="panel-title">Headlines</div>
            <div class="seg-bar">
              ${filterPills.map(([k, l]) =>
                `<button class="seg-btn ${activeFilter === k ? 'active' : ''}" onclick="setHubNews('${esc(k)}')">${esc(l)}</button>`
              ).join('')}
            </div>
          </div>
          <div class="list-rows">
            ${news.slice(0, 12).map((a) => `
              <a class="row-item clickable" href="${esc(a.link)}" target="_blank" rel="noopener">
                <div class="row-main">
                  <span class="row-title">${esc(a.title)}</span>
                  <div class="row-sub"><span class="tag">${esc(a.teamLabel)}</span><span>${esc(a.source)}</span><span>·</span><span>${esc(fmtRel(a.pubDate))}</span></div>
                </div>
              </a>
            `).join('') || '<div class="empty">No headlines right now.</div>'}
          </div>
        </div>
      </div>
    </div>
  `;
}

// ---------- VIEW 2: NBA TEAMS (PISTONS, WARRIORS, OR ANY NBA CATALOG TEAM) ----------
const NBA_TEAM_UI = {
  pistons: { fullName: 'Detroit Pistons', shortName: 'Pistons', city: 'Detroit', radio: '97.1 FM', subreddit: 'r/DetroitPistons', confLabel: 'East', defaultConf: 'east', calcPrefix: 'p_' },
  warriors: { fullName: 'Golden State Warriors', shortName: 'Warriors', city: 'San Francisco', radio: '95.7 The Game', subreddit: 'r/warriors', confLabel: 'West', defaultConf: 'west', calcPrefix: 'w_' }
};

function getNbaCfg(teamKey) {
  if (NBA_TEAM_UI[teamKey]) return NBA_TEAM_UI[teamKey];
  const m = getTeamMeta(teamKey);
  const conf = m.conference === 'west' ? 'west' : 'east';
  return {
    fullName: m.fullName || m.name || teamKey,
    shortName: m.shortName || m.name || teamKey,
    city: 'Home',
    radio: `${m.shortName || 'Team'} Radio`,
    subreddit: m.subreddit ? `r/${m.subreddit}` : 'r/nba',
    confLabel: conf === 'west' ? 'West' : 'East',
    defaultConf: conf,
    calcPrefix: `${teamKey}_`
  };
}

function renderNbaTeam(teamKey, tab) {
  const cfg = getNbaCfg(teamKey);
  if (tab === 'overview') {
    const ov = APP.cache[`${teamKey}_overview`];
    if (!ov) return `<div class="stack"><div class="skel" style="height:170px"></div><div class="skel"></div></div>`;
    const team = ov.team || {}, live = ov.scoreboard?.teamGame || ov.scoreboard?.pistonsGame, next = ov.schedule?.nextGame, last = ov.schedule?.lastGame, st = ov.standings?.teamStanding || ov.standings?.pistonsStanding;
    const isLive = live && live.state === 'in';
    return `
      <div class="stack">
        <div class="hero-card">
          <div class="hero-top">
            <div>${isLive ? `<span class="tag tag-live">LIVE</span> <span class="muted">${esc(live.statusDetail)}</span>` : `<span class="tag tag-accent">Next Game</span> ${next?.isB2B ? '<span class="tag tag-warn">B2B</span>' : ''} <span class="muted">${esc(fmtDate(next?.date))}</span>`}</div>
            ${isLive ? `<button class="quiet-btn" onclick="openBox('${esc(live.id)}','nba')">Box Score</button>` : (last ? `<button class="quiet-btn" onclick="openBox('${esc(last.id)}','nba')">Last: ${esc(last.resultText)} ${last.isHome ? 'vs' : '@'} ${esc(last.opponent.abbr)} →</button>` : '')}
          </div>
          ${isLive ? `
            <div class="hero-match">
              <div class="hero-team">${crestHtml(live.away.logo, 'lg')}<div class="hero-team-name">${esc(live.away.shortName)}</div></div>
              <div class="hero-score">${esc(live.away.score)} — ${esc(live.home.score)}</div>
              <div class="hero-team right"><div class="hero-team-name">${esc(live.home.shortName)}</div>${crestHtml(live.home.logo, 'lg')}</div>
            </div>
            <div class="hero-foot"><span style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">${watchPillHtml(live.broadcasts, teamKey, 'NBA')}<span>· ${esc(cfg.radio)}</span></span><span>${esc(live.venue)}</span></div>
          ` : next ? `
            <div class="hero-match">
              <div class="hero-team">${crestHtml(team.logo, 'lg')}<div><div class="hero-team-name">${esc(team.name || cfg.fullName)}</div><div class="muted">${esc(team.record)} · ${next.isHome ? 'Home' : 'Away'}</div></div></div>
              <div class="hero-countdown" data-tipoff="${esc(next.date)}"></div>
              <div class="hero-team right"><div><div class="hero-team-name">${esc(next.opponent.name)}</div><div class="muted">${next.isHome ? 'Visiting' : 'Host'}</div></div>${crestHtml(next.opponent.logo, 'lg')}</div>
            </div>
            <div class="hero-foot"><span style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">${watchPillHtml(next.broadcasts, teamKey, 'NBA')}<span>· Radio: ${esc(cfg.radio)}</span></span><span>${esc(next.venue)}</span></div>
          ` : ''}
        </div>

        <div class="metrics-row">
          <div class="metric"><div class="metric-label">Record</div><div class="metric-val">${esc(team.record || '—')}</div><div class="metric-sub">Home ${esc(team.homeRecord)} · Away ${esc(team.awayRecord)}</div></div>
          <div class="metric"><div class="metric-label">${esc(cfg.confLabel)} Seed</div><div class="metric-val accent">${st ? `#${st.seed}` : '—'}</div><div class="metric-sub">${st ? `${esc(st.gb)} GB in ${esc(cfg.confLabel)}` : ''}</div></div>
          <div class="metric"><div class="metric-label">Point Diff</div><div class="metric-val ${(st?.diffNum ?? 0) >= 0 ? 'pos-val' : 'neg-val'}">${esc(st?.diff || '—')}</div><div class="metric-sub">PPG ${esc(st?.ppg || '—')} · Opp ${esc(st?.oppg || '—')}</div></div>
          <div class="metric"><div class="metric-label">Streak</div><div class="metric-val">${esc(st?.streak || '—')}</div><div class="metric-sub">Last 10: ${esc(st?.l10 || ov.schedule?.last10 || '—')}</div></div>
        </div>

        <div class="panel">
          <div class="panel-head"><div class="panel-title">Latest Headlines</div><button class="quiet-btn" onclick="goTab('buzz')">All News &amp; Reddit →</button></div>
          <div class="list-rows">
            ${(ov.topNews || []).slice(0, 6).map((a) => `
              <a class="row-item clickable" href="${esc(a.link)}" target="_blank" rel="noopener">
                <div class="row-main"><span class="row-title">${esc(a.title)}</span><div class="row-sub"><span>${esc(a.source)}</span><span>·</span><span>${esc(fmtRel(a.pubDate))}</span></div></div>
              </a>
            `).join('')}
          </div>
        </div>
      </div>
    `;
  }

  if (tab === 'games') {
    const s = APP.cache[`${teamKey}_games`] || APP.cache[`${teamKey}_overview`];
    if (!s) return `<div class="skel" style="height:260px"></div>`;
    const gm = APP.ui.gamesMode || 'recent';
    const gameRows = gm === 'upcoming'
      ? ((s.schedule?.upcomingGames || []).slice(0, 12).map((g) => `
          <div class="row-item clickable" onclick="openBox('${esc(g.id)}','nba')">
            <div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1;">${crestHtml(g.opponent.logo, 'xs')}<div class="row-main"><div class="row-title">${g.isHome ? 'vs' : '@'} ${esc(g.opponent.shortName)} ${g.isB2B ? '<span class="tag tag-warn">B2B</span>' : ''}</div><div class="row-sub">${esc(fmtDate(g.date))}</div></div></div>
            ${watchPillHtml(g.broadcasts, teamKey, 'NBA')}
          </div>
        `).join('') || '<div class="empty">No upcoming games scheduled.</div>')
      : ((s.schedule?.recentGames || []).slice(0, 12).map((g) => `
          <div class="row-item clickable" onclick="openBox('${esc(g.id)}','nba')">
            <div style="display:flex;align-items:center;gap:10px;"><span class="tag ${g.won ? 'tag-win' : 'tag-loss'}">${g.won ? 'W' : 'L'}</span>${crestHtml(g.opponent.logo, 'xs')}<span class="row-title">${g.isHome ? 'vs' : '@'} ${esc(g.opponent.shortName)}</span></div>
            <div class="mono" style="font-weight:600;">${esc(g.detScore)}–${esc(g.oppScore)}</div>
          </div>
        `).join('') || '<div class="empty">No recent games found.</div>');

    return `
      <div class="stack">
        <div class="panel">
          <div class="panel-head">
            <div><div class="panel-title">Games</div><div class="panel-sub">${gm === 'recent' ? 'Tap for box score' : 'Upcoming NBA schedule'}</div></div>
            <div class="seg-bar">
              <button class="seg-btn ${gm === 'recent' ? 'active' : ''}" onclick="setGamesMode('recent')">Recent</button>
              <button class="seg-btn ${gm === 'upcoming' ? 'active' : ''}" onclick="setGamesMode('upcoming')">Upcoming</button>
            </div>
          </div>
          <div class="list-rows">${gameRows}</div>
        </div>
      </div>
    `;
  }

  if (tab === 'standings') {
    const st = APP.cache[`${teamKey}_standings`] || APP.cache[`${teamKey}_overview`]?.standings;
    if (!st) return `<div class="skel" style="height:280px"></div>`;
    const activeConf = (APP.ui.conf === 'east' || APP.ui.conf === 'west') ? APP.ui.conf : cfg.defaultConf;
    const conf = activeConf === 'west' ? st?.west : st?.east;
    if (!conf) return `<div class="panel"><div class="empty">Standings unavailable right now.</div></div>`;
    return `
      <div class="panel">
        <div class="panel-head">
          <div><div class="panel-title">NBA Standings</div><div class="panel-sub">Top 6 Playoffs · 7–10 Play-In</div></div>
          <div class="seg-bar">
            <button class="seg-btn ${activeConf !== 'west' ? 'active' : ''}" onclick="setConf('east')">East</button>
            <button class="seg-btn ${activeConf === 'west' ? 'active' : ''}" onclick="setConf('west')">West</button>
          </div>
        </div>
        <div class="table-wrap"><table class="tbl">
          <thead><tr><th>Team</th><th class="num">W-L</th><th class="num">GB</th><th class="num">L10</th><th class="num">STRK</th><th class="num">DIFF</th></tr></thead>
          <tbody>${conf.teams.map((t, i) => `
            <tr class="${t.isPistons || t.isTeam ? 'hl' : ''} ${i === 5 || i === 9 ? 'cutline' : ''}">
              <td><span class="mono dim" style="display:inline-block;width:20px;">${t.seed}</span>${crestHtml(t.logo, 'xs', 'margin-right:7px;')}${esc(t.name)}</td>
              <td class="num">${t.wins}-${t.losses}</td><td class="num">${esc(t.gb)}</td><td class="num">${esc(t.l10)}</td><td class="num">${esc(t.streak)}</td>
              <td class="num ${t.diffNum >= 0 ? 'pos-val' : 'neg-val'}">${esc(t.diff)}</td>
            </tr>`).join('')}</tbody>
        </table></div>
      </div>
    `;
  }

  if (tab === 'markets') return renderSharedMarkets(APP.cache[`${teamKey}_markets`], cfg.shortName, `No active ${cfg.shortName} markets.`);

  if (tab === 'stats') {
    const r = APP.cache[`${teamKey}_roster`];
    if (!r) return `<div class="skel" style="height:280px"></div>`;
    const mode = APP.ui.pistonsStatMode;
    const cols = mode === 'advanced'
      ? [{ k: 'mpg', l: 'MIN' }, { k: 'pts', l: 'PTS' }, { k: 'tsPct', l: 'TS%' }, { k: 'efgPct', l: 'eFG%' }, { k: 'usgProxy', l: 'USG%' }, { k: 'gmSc', l: 'GmSc' }, { k: 'astTo', l: 'AST/TO' }, { k: 'stocks36', l: 'STK/36' }]
      : mode === 'per36'
      ? [{ k: 'gp', l: 'GP' }, { k: 'mpg', l: 'MIN' }, { k: 'pts36', l: 'PTS/36' }, { k: 'reb36', l: 'REB/36' }, { k: 'ast36', l: 'AST/36' }, { k: 'stocks36', l: 'STK/36' }, { k: 'tsPct', l: 'TS%' }]
      : [{ k: 'gp', l: 'GP' }, { k: 'mpg', l: 'MIN' }, { k: 'pts', l: 'PTS' }, { k: 'reb', l: 'REB' }, { k: 'ast', l: 'AST' }, { k: 'stl', l: 'STL' }, { k: 'blk', l: 'BLK' }, { k: 'fgPct', l: 'FG%' }, { k: 'tpPct', l: '3P%' }];
    const sorted = [...(r.players || [])].sort((a, b) => {
      const va = APP.ui.pistonsSortKey === 'name' ? a.name : (a.stats[APP.ui.pistonsSortKey] ?? 0);
      const vb = APP.ui.pistonsSortKey === 'name' ? b.name : (b.stats[APP.ui.pistonsSortKey] ?? 0);
      const d = APP.ui.pistonsSortDir === 'asc' ? 1 : -1;
      return typeof va === 'string' ? va.localeCompare(vb) * d : (va - vb) * d;
    });

    return `
      <div class="stack">
        ${(r.pistonsInjuries?.length || r.nextOpponentInjuries?.injuries?.length) ? `
          <div class="grid-2">
            <div class="panel"><div class="panel-head"><div class="panel-title">${esc(cfg.shortName)} Injuries</div></div><div class="list-rows">${(r.pistonsInjuries || []).map((i) => `<div class="row-item"><div class="row-main"><div class="row-title">${esc(i.name)}</div><div class="row-sub">${esc(i.detail)}</div></div><span class="tag ${injuryTagClass(i.status)}">${esc(i.status)}</span></div>`).join('') || '<div class="muted">Clean injury report</div>'}</div></div>
            <div class="panel"><div class="panel-head"><div class="panel-title">${esc(r.nextOpponent?.shortName || 'Opponent')} Injuries</div></div><div class="list-rows">${(r.nextOpponentInjuries?.injuries || []).map((i) => `<div class="row-item"><div class="row-main"><div class="row-title">${esc(i.name)}</div><div class="row-sub">${esc(i.detail)}</div></div><span class="tag ${injuryTagClass(i.status)}">${esc(i.status)}</span></div>`).join('') || '<div class="muted">None listed</div>'}</div></div>
          </div>
        ` : ''}
        <div class="panel">
          <div class="panel-head">
            <div class="panel-title">Roster &amp; Advanced Stats</div>
            <div class="seg-bar">
              <button class="seg-btn ${mode === 'perGame' ? 'active' : ''}" onclick="setPistonsStatMode('perGame')">Per Game</button>
              <button class="seg-btn ${mode === 'advanced' ? 'active' : ''}" onclick="setPistonsStatMode('advanced')">Advanced</button>
              <button class="seg-btn ${mode === 'per36' ? 'active' : ''}" onclick="setPistonsStatMode('per36')">Per 36</button>
            </div>
          </div>
          <div class="table-wrap"><table class="tbl">
            <thead><tr><th class="sort" onclick="sortPistons('name')">Player</th><th>Pos</th>${cols.map((c) => `<th class="num sort" onclick="sortPistons('${c.k}')">${c.l}</th>`).join('')}</tr></thead>
            <tbody>${sorted.map((p) => `
              <tr>
                <td><div style="display:flex;align-items:center;gap:8px;"><img class="avatar-xs" src="${esc(p.headshot)}" alt="" loading="lazy"/><span>${esc(p.name)}</span>${p.injury ? `<span class="tag ${injuryTagClass(p.injury.status)}">${esc(p.injury.status)}</span>` : ''}</div></td>
                <td class="dim">${esc(p.position)}</td>
                ${cols.map((c) => `<td class="num">${p.stats[c.k] ?? '—'}${c.l.includes('%') && p.stats[c.k] ? '%' : ''}</td>`).join('')}
              </tr>`).join('')}</tbody>
          </table></div>
        </div>
      </div>
    `;
  }

  if (tab === 'media') return renderSharedMedia(APP.cache[`${teamKey}_videos`], APP.cache[`${teamKey}_podcasts`], teamKey);
  if (tab === 'buzz') return renderSharedBuzz(APP.cache[`${teamKey}_news`], APP.cache[`${teamKey}_socials`], cfg.subreddit);

  if (tab === 'cap') {
    const c = APP.cache[`${teamKey}_cap`];
    if (!c) return `<div class="skel" style="height:260px"></div>`;
    const th = c.thresholds;
    const pref = cfg.calcPrefix;
    const sel = (c.payroll || []).filter((p) => APP.ui.calcSelected.has(`${pref}${p.player}`));
    const out = sel.reduce((s, p) => s + (p.s2627 || 0), 0);
    const maxIn = out > 0 ? Math.max(0, Math.min(Math.round(out * 1.25 + 250000), th.firstApron - (th.teamTotal2627 - out))) : 0;
    const picks = c.draftPicks || [];
    const ownFirsts = picks.filter((d) => d.tradeable).length;
    const taxBelow = th.taxRoom >= 0;
    const apronBelow = th.firstApronRoom >= 0;
    return `
      <div class="stack">
        <div class="metrics-row">
          <div class="metric"><div class="metric-label">2026–27 Payroll</div><div class="metric-val accent">${fmtMoney(th.teamTotal2627)}</div><div class="metric-sub">Cap ${fmtMoney(th.salaryCap)}</div></div>
          <div class="metric"><div class="metric-label">${taxBelow ? 'Below Tax' : 'Over Tax'}</div><div class="metric-val ${taxBelow ? 'pos-val' : 'neg-val'}">${fmtMoney(Math.abs(th.taxRoom))}</div><div class="metric-sub">Tax ${fmtMoney(th.luxuryTax)}</div></div>
          <div class="metric"><div class="metric-label">${apronBelow ? 'Below 1st Apron' : 'Over 1st Apron'}</div><div class="metric-val">${fmtMoney(Math.abs(th.firstApronRoom))}</div><div class="metric-sub">1st Apron ${fmtMoney(th.firstApron)}</div></div>
          <div class="metric"><div class="metric-label">Tradeable 1sts</div><div class="metric-val">${ownFirsts} of ${picks.length}</div><div class="metric-sub">${picks.length ? `${picks[0].year}–${picks[picks.length - 1].year}` : ''}</div></div>
        </div>
        <div class="panel">
          <div class="panel-head">
            <div><div class="panel-title">Contracts &amp; Trade Matcher</div><div class="panel-sub">${sel.length ? `Outgoing ${fmtMoney(out)} · Max Legal Incoming ${fmtMoney(maxIn)}` : 'Select players to calculate CBA trade salary matching'}</div></div>
            ${sel.length ? `<button class="quiet-btn" onclick="clearCalc()">Reset</button>` : ''}
          </div>
          <div class="table-wrap"><table class="tbl has-chk">
            <thead><tr><th></th><th>Player</th><th class="num">26–27</th><th class="num">27–28</th><th class="num">28–29</th><th>Status</th></tr></thead>
            <tbody>${(c.payroll || []).map((p) => {
              const chk = APP.ui.calcSelected.has(`${pref}${p.player}`);
              return `<tr class="${chk ? 'hl' : ''}"><td><input type="checkbox" ${chk ? 'checked' : ''} ${!p.s2627 ? 'disabled' : ''} onchange="toggleCalc('${pref}${esc(p.player).replace(/'/g, '&#39;')}')"/></td><td>${esc(p.player)} <span class="dim">${esc(p.pos)}</span></td><td class="num">${fmtMoney(p.s2627)}</td><td class="num">${fmtMoney(p.s2728)}</td><td class="num">${fmtMoney(p.s2829)}</td><td><span class="tag">${esc(p.status)}</span></td></tr>`;
            }).join('')}</tbody>
          </table></div>
        </div>
        <div class="panel">
          <div class="panel-head"><div class="panel-title">Future Draft Picks</div></div>
          <div class="table-wrap"><table class="tbl">
            <thead><tr><th>Year</th><th>1st Round</th><th>2nd Round</th></tr></thead>
            <tbody>${picks.map((d) => `<tr><td class="mono accent">${d.year}</td><td>${esc(d.firstRound)}</td><td class="muted" style="white-space:normal;">${esc(d.secondRound)}</td></tr>`).join('')}</tbody>
          </table></div>
        </div>
      </div>
    `;
  }
  return '';
}

// ---------- VIEW 3: NFL TEAMS (LIONS, 49ERS, OR ANY NFL CATALOG TEAM) ----------
const NFL_TEAM_UI = {
  lions: { fullName: 'Detroit Lions', shortName: 'Lions', city: 'Detroit', radio: '97.1 FM', subreddit: 'r/detroitlions', confLabel: 'NFC', defaultConf: 'nfc', calcPrefix: 'l_' },
  niners: { fullName: 'San Francisco 49ers', shortName: '49ers', city: 'Santa Clara', radio: 'KNBR 680', subreddit: 'r/49ers', confLabel: 'NFC', defaultConf: 'nfc', calcPrefix: 'n_' }
};

function getNflCfg(teamKey) {
  if (NFL_TEAM_UI[teamKey]) return NFL_TEAM_UI[teamKey];
  const m = getTeamMeta(teamKey);
  const conf = m.conference === 'afc' ? 'afc' : 'nfc';
  return {
    fullName: m.fullName || m.name || teamKey,
    shortName: m.shortName || m.name || teamKey,
    city: 'Home',
    radio: `${m.shortName || 'Team'} Radio`,
    subreddit: m.subreddit ? `r/${m.subreddit}` : 'r/nfl',
    confLabel: conf === 'afc' ? 'AFC' : 'NFC',
    defaultConf: conf,
    calcPrefix: `${teamKey}_`
  };
}

function renderNflTeam(teamKey, tab) {
  const cfg = getNflCfg(teamKey);
  if (tab === 'overview') {
    const ov = APP.cache[`${teamKey}_overview`];
    if (!ov) return `<div class="stack"><div class="skel" style="height:170px"></div><div class="skel"></div></div>`;
    const team = ov.team || {}, live = ov.scoreboard?.teamGame || ov.scoreboard?.lionsGame, next = ov.schedule?.nextGame, last = ov.schedule?.lastGame, st = ov.standings?.teamStanding || ov.standings?.lionsStanding;
    const isLive = live && live.state === 'in';
    return `
      <div class="stack">
        <div class="hero-card">
          <div class="hero-top">
            <div>${isLive ? `<span class="tag tag-live">LIVE</span> <span class="muted">${esc(live.statusDetail)}</span>` : `<span class="tag tag-accent">${esc(next?.weekText || 'Next Game')}</span> ${next?.isPrimetime ? '<span class="tag">Primetime</span>' : ''} <span class="muted">${esc(fmtDate(next?.date))}</span>`}</div>
            ${isLive ? `<button class="quiet-btn" onclick="openBox('${esc(live.id)}','nfl')">Box Score</button>` : (last ? `<button class="quiet-btn" onclick="openBox('${esc(last.id)}','nfl')">Last: ${esc(last.resultText)} ${last.isHome ? 'vs' : '@'} ${esc(last.opponent.abbr)} →</button>` : '')}
          </div>
          ${isLive ? `
            <div class="hero-match">
              <div class="hero-team">${crestHtml(live.away.logo, 'lg')}<div class="hero-team-name">${esc(live.away.shortName)}</div></div>
              <div class="hero-score">${esc(live.away.score)} — ${esc(live.home.score)}</div>
              <div class="hero-team right"><div class="hero-team-name">${esc(live.home.shortName)}</div>${crestHtml(live.home.logo, 'lg')}</div>
            </div>
            <div class="hero-foot"><span style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">${watchPillHtml(live.broadcasts, teamKey, 'NFL')}<span>· ${esc(cfg.radio)}</span></span><span>${esc(live.situation?.downDistanceText || live.venue)}</span></div>
          ` : next ? `
            <div class="hero-match">
              <div class="hero-team">${crestHtml(team.logo, 'lg')}<div><div class="hero-team-name">${esc(team.name || cfg.fullName)}</div><div class="muted">${esc(team.record)} · ${next.isHome ? 'Home' : 'Away'}</div></div></div>
              <div class="hero-countdown" data-tipoff="${esc(next.date)}"></div>
              <div class="hero-team right"><div><div class="hero-team-name">${esc(next.opponent.name)}</div><div class="muted">${next.isHome ? 'Visiting' : 'Host'}</div></div>${crestHtml(next.opponent.logo, 'lg')}</div>
            </div>
            <div class="hero-foot"><span style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">${watchPillHtml(next.broadcasts, teamKey, 'NFL')}<span>· Radio: ${esc(cfg.radio)}</span></span><span>${esc(next.venue)}</span></div>
          ` : ''}
        </div>

        <div class="metrics-row">
          <div class="metric"><div class="metric-label">Record</div><div class="metric-val">${esc(team.record || '—')}</div><div class="metric-sub">Home ${esc(team.homeRecord)} · Away ${esc(team.awayRecord)}</div></div>
          <div class="metric"><div class="metric-label">${esc(cfg.confLabel)} Seed</div><div class="metric-val accent">${st ? `#${st.seed}` : '—'}</div><div class="metric-sub">${esc(team.standingSummary || '')}</div></div>
          <div class="metric"><div class="metric-label">Point Diff</div><div class="metric-val ${(st?.diffNum ?? 0) >= 0 ? 'pos-val' : 'neg-val'}">${esc(st?.diff || '—')}</div><div class="metric-sub">PF ${esc(st?.pf || '—')} · PA ${esc(st?.pa || '—')}</div></div>
          <div class="metric"><div class="metric-label">Streak</div><div class="metric-val">${esc(st?.streak || '—')}</div><div class="metric-sub">Last 5: ${esc(ov.schedule?.last5 || '—')}</div></div>
        </div>

        <div class="panel">
          <div class="panel-head"><div class="panel-title">Latest Headlines</div><button class="quiet-btn" onclick="goTab('buzz')">All News &amp; Reddit →</button></div>
          <div class="list-rows">
            ${(ov.topNews || []).slice(0, 6).map((a) => `
              <a class="row-item clickable" href="${esc(a.link)}" target="_blank" rel="noopener">
                <div class="row-main"><span class="row-title">${esc(a.title)}</span><div class="row-sub"><span>${esc(a.source)}</span><span>·</span><span>${esc(fmtRel(a.pubDate))}</span></div></div>
              </a>
            `).join('')}
          </div>
        </div>
      </div>
    `;
  }

  if (tab === 'games') {
    const s = APP.cache[`${teamKey}_games`] || APP.cache[`${teamKey}_overview`];
    if (!s) return `<div class="skel" style="height:260px"></div>`;
    const gm = APP.ui.gamesMode || 'recent';
    const gameRows = gm === 'upcoming'
      ? ((s.schedule?.upcomingGames || []).map((g) => `
          <div class="row-item clickable" onclick="openBox('${esc(g.id)}','nfl')">
            <div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1;">${crestHtml(g.opponent.logo, 'xs')}<div class="row-main"><div class="row-title">${esc(g.weekText)} · ${g.isHome ? 'vs' : '@'} ${esc(g.opponent.shortName)}</div><div class="row-sub">${esc(fmtDate(g.date))}</div></div></div>
            ${watchPillHtml(g.broadcasts, teamKey, 'NFL')}
          </div>
        `).join('') || '<div class="empty">Regular season complete.</div>')
      : ((s.schedule?.recentGames || []).map((g) => `
          <div class="row-item clickable" onclick="openBox('${esc(g.id)}','nfl')">
            <div style="display:flex;align-items:center;gap:10px;"><span class="tag ${g.won ? 'tag-win' : 'tag-loss'}">${g.won ? 'W' : 'L'}</span>${crestHtml(g.opponent.logo, 'xs')}<span class="row-title">${esc(g.weekText)} · ${g.isHome ? 'vs' : '@'} ${esc(g.opponent.shortName)}</span></div>
            <div class="mono" style="font-weight:600;">${esc(g.detScore)}–${esc(g.oppScore)}</div>
          </div>
        `).join('') || '<div class="empty">No recent games found.</div>');

    return `
      <div class="stack">
        <div class="panel">
          <div class="panel-head">
            <div><div class="panel-title">Games</div><div class="panel-sub">${gm === 'recent' ? 'Tap for NFL box score' : 'Remaining 2026 NFL schedule'}</div></div>
            <div class="seg-bar">
              <button class="seg-btn ${gm === 'recent' ? 'active' : ''}" onclick="setGamesMode('recent')">Recent</button>
              <button class="seg-btn ${gm === 'upcoming' ? 'active' : ''}" onclick="setGamesMode('upcoming')">Upcoming</button>
            </div>
          </div>
          <div class="list-rows">${gameRows}</div>
        </div>
      </div>
    `;
  }

  if (tab === 'standings') {
    const st = APP.cache[`${teamKey}_standings`] || APP.cache[`${teamKey}_overview`]?.standings;
    if (!st) return `<div class="skel" style="height:280px"></div>`;
    const activeConf = (APP.ui.conf === 'nfc' || APP.ui.conf === 'afc') ? APP.ui.conf : cfg.defaultConf;
    const conf = activeConf === 'afc' ? st?.afc : st?.nfc;
    if (!conf) return `<div class="panel"><div class="empty">Standings unavailable right now.</div></div>`;
    return `
      <div class="panel">
        <div class="panel-head">
          <div><div class="panel-title">NFL Playoff Picture</div><div class="panel-sub">#1 Bye · Top 7 Playoffs</div></div>
          <div class="seg-bar">
            <button class="seg-btn ${activeConf !== 'afc' ? 'active' : ''}" onclick="setConf('nfc')">NFC</button>
            <button class="seg-btn ${activeConf === 'afc' ? 'active' : ''}" onclick="setConf('afc')">AFC</button>
          </div>
        </div>
        <div class="table-wrap"><table class="tbl">
          <thead><tr><th>Team</th><th class="num">W-L</th><th class="num">DIV</th><th class="num">PF</th><th class="num">PA</th><th class="num">DIFF</th></tr></thead>
          <tbody>${conf.teams.map((t, i) => `
            <tr class="${t.isLions || t.isTeam ? 'hl' : ''} ${i === 0 || i === 6 ? 'cutline' : ''}">
              <td><span class="mono dim" style="display:inline-block;width:20px;">${t.seed}</span>${crestHtml(t.logo, 'xs', 'margin-right:7px;')}${esc(t.name)}</td>
              <td class="num">${t.wins}-${t.losses}${t.ties ? `-${t.ties}` : ''}</td><td class="num">${esc(t.div)}</td><td class="num">${esc(t.pf)}</td><td class="num">${esc(t.pa)}</td>
              <td class="num ${t.diffNum >= 0 ? 'pos-val' : 'neg-val'}">${esc(t.diff)}</td>
            </tr>`).join('')}</tbody>
        </table></div>
      </div>
    `;
  }

  if (tab === 'markets') return renderSharedMarkets(APP.cache[`${teamKey}_markets`], cfg.shortName, `No active ${cfg.shortName} markets.`);

  if (tab === 'stats') {
    const r = APP.cache[`${teamKey}_roster`];
    if (!r) return `<div class="skel" style="height:280px"></div>`;
    const cat = APP.ui.lionsStatCat;
    const rows = r.stats?.[cat] || [];
    const fmtInt = (v) => Number.isFinite(Number(v)) ? Number(v).toLocaleString() : '0';
    let tbl = '';
    if (cat === 'passing') tbl = `<table class="tbl"><thead><tr><th>Player</th><th class="num">CMP/ATT</th><th class="num">CMP%</th><th class="num">YDS</th><th class="num">TD</th><th class="num">INT</th><th class="num">RTG</th><th class="num">ANY/A</th></tr></thead><tbody>${rows.map((p) => `<tr><td>${esc(p.name)}</td><td class="num">${p.comp}/${p.att}</td><td class="num">${p.compPct}%</td><td class="num accent">${fmtInt(p.yds)}</td><td class="num">${p.td}</td><td class="num">${p.ints}</td><td class="num">${p.rating}</td><td class="num pos-val">${p.anyA}</td></tr>`).join('')}</tbody></table>`;
    else if (cat === 'rushing') tbl = `<table class="tbl"><thead><tr><th>Player</th><th class="num">ATT</th><th class="num">YDS</th><th class="num">YPC</th><th class="num">YPG</th><th class="num">TD</th><th class="num">LNG</th></tr></thead><tbody>${rows.map((p) => `<tr><td>${esc(p.name)}</td><td class="num">${p.att}</td><td class="num accent">${fmtInt(p.yds)}</td><td class="num pos-val">${p.ypc}</td><td class="num">${p.ypg}</td><td class="num">${p.td}</td><td class="num">${p.lng}</td></tr>`).join('')}</tbody></table>`;
    else if (cat === 'receiving') tbl = `<table class="tbl"><thead><tr><th>Player</th><th class="num">REC</th><th class="num">TGT</th><th class="num">CTCH%</th><th class="num">YDS</th><th class="num">Y/TGT</th><th class="num">TD</th><th class="num">PPR/G</th></tr></thead><tbody>${rows.map((p) => `<tr><td>${esc(p.name)}</td><td class="num">${p.rec}</td><td class="num">${p.tgts}</td><td class="num">${p.catchPct}%</td><td class="num accent">${fmtInt(p.yds)}</td><td class="num pos-val">${p.ypt}</td><td class="num">${p.td}</td><td class="num">${p.pprPg}</td></tr>`).join('')}</tbody></table>`;
    else tbl = `<table class="tbl"><thead><tr><th>Player</th><th>Pos</th><th class="num">TKL</th><th class="num">SACKS</th><th class="num">TFL</th><th class="num">PD</th><th class="num">INT</th><th class="num">FF</th></tr></thead><tbody>${rows.map((p) => `<tr><td>${esc(p.name)}</td><td class="dim">${esc(p.position)}</td><td class="num">${p.tackles}</td><td class="num accent">${p.sacks}</td><td class="num">${p.tfl}</td><td class="num">${p.pd}</td><td class="num pos-val">${p.ints}</td><td class="num">${p.ff}</td></tr>`).join('')}</tbody></table>`;

    const sortInj = (list) => [...(list || [])].sort((a, b) => {
      const rank = (s) => {
        const l = String(s || '').toLowerCase();
        if (l.includes('out') || l.includes('ir') || l.includes('reserve')) return 0;
        if (l.includes('doubt') || l.includes('quest')) return 1;
        return 2;
      };
      return rank(a.status) - rank(b.status);
    });

    return `
      <div class="stack">
        ${(r.lionsInjuries?.length || r.nextOpponentInjuries?.injuries?.length) ? `
          <div class="grid-2">
            <div class="panel"><div class="panel-head"><div class="panel-title">${esc(cfg.shortName)} Injuries</div></div><div class="list-rows">${sortInj(r.lionsInjuries).slice(0, 8).map((i) => `<div class="row-item"><div class="row-main"><div class="row-title">${esc(i.name)} <span class="dim">${esc(i.position)}</span></div><div class="row-sub">${esc(i.detail)}</div></div><span class="tag ${injuryTagClass(i.status)}">${esc(i.status)}</span></div>`).join('') || '<div class="muted">Clean report</div>'}</div></div>
            <div class="panel"><div class="panel-head"><div class="panel-title">${esc(r.nextOpponent?.shortName || 'Opponent')} Injuries</div></div><div class="list-rows">${sortInj(r.nextOpponentInjuries?.injuries).slice(0, 8).map((i) => `<div class="row-item"><div class="row-main"><div class="row-title">${esc(i.name)} <span class="dim">${esc(i.position)}</span></div><div class="row-sub">${esc(i.detail)}</div></div><span class="tag ${injuryTagClass(i.status)}">${esc(i.status)}</span></div>`).join('') || '<div class="muted">None listed</div>'}</div></div>
          </div>
        ` : ''}
        <div class="panel">
          <div class="panel-head">
            <div class="panel-title">2026 Player Stats</div>
            <div class="seg-bar">
              ${['passing', 'rushing', 'receiving', 'defense'].map((c) => `<button class="seg-btn ${cat === c ? 'active' : ''}" onclick="setLionsStat('${c}')">${c[0].toUpperCase() + c.slice(1)}</button>`).join('')}
            </div>
          </div>
          <div class="table-wrap">${rows.length ? tbl : '<div class="empty">No stats available.</div>'}</div>
        </div>
      </div>
    `;
  }

  if (tab === 'media') return renderSharedMedia(APP.cache[`${teamKey}_videos`], APP.cache[`${teamKey}_podcasts`], teamKey);
  if (tab === 'buzz') return renderSharedBuzz(APP.cache[`${teamKey}_news`], APP.cache[`${teamKey}_socials`], cfg.subreddit);

  if (tab === 'cap') {
    const c = APP.cache[`${teamKey}_cap`];
    if (!c) return `<div class="skel" style="height:260px"></div>`;
    const th = c.thresholds;
    const pref = cfg.calcPrefix;
    const sel = (c.payroll || []).filter((p) => APP.ui.calcSelected.has(`${pref}${p.player}`));
    const saved = sel.reduce((s, p) => s + (p.restructureSave || 0), 0);
    return `
      <div class="stack">
        <div class="metrics-row">
          <div class="metric"><div class="metric-label">2026 Cap Space</div><div class="metric-val pos-val">${fmtMoney(th.capSpace2026)}</div><div class="metric-sub">${esc(th.capSpaceRank)} in NFL</div></div>
          <div class="metric"><div class="metric-label">Committed</div><div class="metric-val accent">${fmtMoney(th.activeCommitted)}</div><div class="metric-sub">Cap ${fmtMoney(th.nflSalaryCap)}</div></div>
          <div class="metric"><div class="metric-label">2027 Proj. Space</div><div class="metric-val">${fmtMoney(th.projectedSpace2027 + saved)}</div><div class="metric-sub">${saved ? `+${fmtMoney(saved)} simulated` : 'Pre-restructure'}</div></div>
          <div class="metric"><div class="metric-label">2028 Proj. Space</div><div class="metric-val">${fmtMoney(th.projectedSpace2028)}</div><div class="metric-sub">Long-term room</div></div>
        </div>
        <div class="panel">
          <div class="panel-head">
            <div><div class="panel-title">Contracts &amp; Restructure Simulator</div><div class="panel-sub">${saved ? `Simulated cap freed: +${fmtMoney(saved)}` : 'Check restructure-eligible contracts to simulate added cap space'}</div></div>
            ${sel.length ? `<button class="quiet-btn" onclick="clearCalc()">Reset</button>` : ''}
          </div>
          <div class="table-wrap"><table class="tbl has-chk">
            <thead><tr><th></th><th>Player</th><th class="num">2026</th><th class="num">2027</th><th class="num">Max Save</th><th>Status</th></tr></thead>
            <tbody>${(c.payroll || []).map((p) => {
              const chk = APP.ui.calcSelected.has(`${pref}${p.player}`);
              return `<tr class="${chk ? 'hl' : ''}"><td><input type="checkbox" ${chk ? 'checked' : ''} ${!p.restructureSave ? 'disabled' : ''} onchange="toggleCalc('${pref}${esc(p.player).replace(/'/g, '&#39;')}')"/></td><td>${esc(p.player)} <span class="dim">${esc(p.pos)}</span></td><td class="num">${fmtMoney(p.cap2026)}</td><td class="num">${fmtMoney(p.cap2027)}</td><td class="num pos-val">${p.restructureSave ? fmtMoney(p.restructureSave) : '—'}</td><td><span class="tag">${esc(p.status)}</span></td></tr>`;
            }).join('')}</tbody>
          </table></div>
        </div>
      </div>
    `;
  }
  return '';
}

// ---------- BOX SCORE / CRICKET SCORECARD MODAL (NBA, NFL, FOOTBALL, CRICKET) ----------
let activeCricketSc = null;
let activeCricketInnIdx = 0;

function renderCricketScorecardBody() {
  const sc = activeCricketSc;
  const body = document.getElementById('boxModalBody');
  if (!sc || !body) return;
  const innings = sc.innings || [];
  if (!innings.length) {
    body.innerHTML = `<div class="empty">Scorecard populates once play begins.${sc.status ? `<div class="muted" style="margin-top:6px;">${esc(sc.status)}</div>` : ''}</div>`;
    return;
  }
  const idx = Math.min(Math.max(0, activeCricketInnIdx), innings.length - 1);
  const inn = innings[idx];
  const ex = inn.extras || {};
  const exParts = [
    ex.byes ? `b ${ex.byes}` : '',
    ex.legByes ? `lb ${ex.legByes}` : '',
    ex.wides ? `w ${ex.wides}` : '',
    ex.noBalls ? `nb ${ex.noBalls}` : '',
    ex.penalty ? `p ${ex.penalty}` : ''
  ].filter(Boolean).join(', ');

  const summaryBanner = `
    <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:14px;padding:10px 12px;border-radius:10px;background:var(--surface-subtle);border:1px solid var(--border);">
      <div style="min-width:0;flex:1;">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          ${sc.isLive ? '<span class="tag tag-live">LIVE</span>' : '<span class="tag">' + esc(sc.format || 'Cricket') + '</span>'}
          <span style="font-weight:600;font-size:0.86rem;">${esc(sc.status || sc.state || 'Match Summary')}</span>
        </div>
        ${sc.playerOfTheMatch ? `<div class="muted" style="font-size:0.75rem;margin-top:4px;">Player of the Match: <strong style="color:var(--text);">${esc(sc.playerOfTheMatch)}</strong></div>` : ''}
        ${sc.toss ? `<div class="dim" style="font-size:0.72rem;margin-top:2px;">${esc(sc.toss)}</div>` : ''}
      </div>
      <div style="display:flex;gap:6px;flex-shrink:0;">
        ${sc.isLive ? `<button class="quiet-btn" onclick="openBox('${esc(sc.matchId)}','cricket',undefined,true)">Refresh</button>` : ''}
        ${sc.cricbuzzUrl ? `<a class="quiet-btn" href="${esc(toAndroidIntent(sc.cricbuzzUrl, 'com.cricbuzz.android'))}"${IS_ANDROID ? '' : ' target="_blank" rel="noopener"'}>Cricbuzz ↗</a>` : ''}
      </div>
    </div>
  `;

  const innTabs = `
    <div class="seg-bar" style="margin-bottom:14px;flex-wrap:wrap;">
      ${innings.map((item, i) => `
        <button class="seg-btn ${i === idx ? 'active' : ''}" onclick="setCricketInnings(${i})">
          ${esc(item.teamShort)} · <span class="mono">${esc(item.scoreDisplay)}</span>
        </button>
      `).join('')}
    </div>
  `;

  const batRows = (inn.batters || []).map((b) => {
    const badges = `${b.isCaptain ? ' (c)' : ''}${b.isKeeper ? ' (wk)' : ''}`;
    const notOut = b.isNotOut;
    return `
      <tr class="${notOut ? 'hl' : ''}">
        <td>
          <div style="font-weight:${notOut ? '600' : '500'};">${esc(b.name)}${esc(badges)}</div>
          <div class="${notOut ? 'pos-val' : 'dim'}" style="font-size:0.69rem;white-space:normal;line-height:1.25;max-width:165px;">${esc(b.outDesc)}</div>
        </td>
        <td class="num ${b.runs >= 50 ? 'accent' : ''}" style="font-weight:600;">${b.runs}${notOut ? '*' : ''}</td>
        <td class="num">${b.balls}</td>
        <td class="num">${b.fours}</td>
        <td class="num">${b.sixes}</td>
        <td class="num">${esc(b.strikeRate)}</td>
      </tr>
    `;
  }).join('');

  const bowlRows = (inn.bowlers || []).map((b) => `
    <tr>
      <td>${esc(b.name)}</td>
      <td class="num">${esc(b.overs)}</td>
      <td class="num">${b.maidens}</td>
      <td class="num">${b.runs}</td>
      <td class="num ${b.wickets >= 2 ? 'accent' : ''}" style="font-weight:${b.wickets >= 2 ? '600' : '400'};">${b.wickets}</td>
      <td class="num">${esc(b.economy)}</td>
    </tr>
  `).join('');

  const fowHtml = (inn.fallOfWickets || []).length ? `
    <div style="margin-top:14px;">
      <div class="dim" style="font-size:0.72rem;text-transform:uppercase;letter-spacing:0.04em;margin-bottom:6px;">Fall of Wickets</div>
      <div style="display:flex;flex-wrap:wrap;gap:6px;">
        ${inn.fallOfWickets.map((w) => `<span class="tag mono" style="font-size:0.7rem;">${w.wktNbr}-${w.runs} ${esc(w.batName)} (${esc(w.overs)})</span>`).join('')}
      </div>
    </div>
  ` : '';

  body.innerHTML = `
    ${summaryBanner}
    ${innTabs}
    <div style="margin-bottom:18px;">
      <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:8px;gap:8px;flex-wrap:wrap;">
        <div class="panel-title">${esc(inn.teamName)} Batting</div>
        <span class="mono accent" style="font-size:0.84rem;font-weight:600;">${esc(inn.scoreDisplay)}${inn.runRate ? ` · RR ${esc(inn.runRate)}` : ''}</span>
      </div>
      <div class="table-wrap"><table class="tbl">
        <thead><tr><th>Batter</th><th class="num">R</th><th class="num">B</th><th class="num">4s</th><th class="num">6s</th><th class="num">SR</th></tr></thead>
        <tbody>${batRows}</tbody>
      </table></div>
      <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-top:8px;font-size:0.75rem;color:var(--muted);padding:0 2px;">
        <span>Extras: <strong style="color:var(--text);">${ex.total ?? 0}</strong>${exParts ? ` (${esc(exParts)})` : ''}</span>
        <span class="mono">Total: <strong style="color:var(--text);">${esc(inn.scoreDisplay)}</strong></span>
      </div>
      ${(inn.didNotBat || []).length ? `<div class="dim" style="font-size:0.73rem;margin-top:6px;padding:0 2px;">Did not bat: ${esc(inn.didNotBat.join(', '))}</div>` : ''}
      ${fowHtml}
    </div>
    ${bowlRows ? `
      <div>
        <div class="panel-title" style="margin-bottom:8px;">${esc(inn.bowlTeamName || 'Bowling')} Bowling</div>
        <div class="table-wrap"><table class="tbl">
          <thead><tr><th>Bowler</th><th class="num">O</th><th class="num">M</th><th class="num">R</th><th class="num">W</th><th class="num">ECON</th></tr></thead>
          <tbody>${bowlRows}</tbody>
        </table></div>
      </div>
    ` : ''}
  `;
}

window.setCricketInnings = (idx) => {
  activeCricketInnIdx = idx;
  renderCricketScorecardBody();
};

async function openBox(id, sport, league = 'eng.1', forceRefresh = false) {
  const modal = document.getElementById('boxModal');
  const title = document.getElementById('boxModalTitle');
  const body = document.getElementById('boxModalBody');
  modal.classList.remove('hidden');
  title.textContent = sport === 'cricket' ? 'Loading Scorecard…' : 'Loading…';
  body.innerHTML = `<div class="skel" style="height:220px"></div>`;
  try {
    if (sport === 'cricket') {
      const sc = await apiGet(`/api/cricket/scorecard/${encodeURIComponent(id)}`, forceRefresh);
      activeCricketSc = sc;
      const inns = sc.innings || [];
      activeCricketInnIdx = sc.isLive && inns.length ? inns.length - 1 : 0;
      const scoreSummary = inns.map((i) => `${i.teamShort} ${i.scoreDisplay}`).join(' · ');
      title.textContent = scoreSummary
        ? `${scoreSummary}${sc.matchDesc ? ` · ${sc.matchDesc}` : ''}`
        : `${sc.matchDesc || 'Cricket Scorecard'}${sc.series ? ` · ${sc.series}` : ''}`;
      renderCricketScorecardBody();
      return;
    }

    const endpoint = sport === 'nba' ? `/api/game/${id}` : sport === 'nfl' ? `/api/lions/game/${id}` : `/api/manutd/match/${id}?league=${encodeURIComponent(league)}`;
    const g = await apiGet(endpoint, forceRefresh);
    const a = g.competitors?.[0], b = g.competitors?.[1];
    title.textContent = `${a?.abbr || ''} ${a?.score ?? ''} — ${b?.abbr || ''} ${b?.score ?? ''} · ${g.status || ''}`;

    if (sport === 'nba') {
      body.innerHTML = (g.boxTeams || []).map((bt) => `
        <div style="margin-bottom:20px;">
          <div class="panel-title" style="margin-bottom:8px;">${esc(bt.team.name)}</div>
          <div class="table-wrap"><table class="tbl">
            <thead><tr><th>Player</th><th class="num">MIN</th><th class="num">PTS</th><th class="num">REB</th><th class="num">AST</th><th class="num">FG</th><th class="num">3PT</th><th class="num">+/-</th><th class="num">TS%</th></tr></thead>
            <tbody>${bt.players.filter((p) => !p.didNotPlay).map((p) => `<tr class="${p.starter ? 'hl' : ''}"><td>${esc(p.shortName)}</td><td class="num">${esc(p.min)}</td><td class="num accent">${p.pts}</td><td class="num">${p.reb}</td><td class="num">${p.ast}</td><td class="num">${esc(p.fg)}</td><td class="num">${esc(p.tp)}</td><td class="num">${esc(p.plusMinus)}</td><td class="num">${p.tsPct}%</td></tr>`).join('')}</tbody>
          </table></div>
        </div>
      `).join('') || `<div class="empty">Box score populates at tip-off · ${esc(g.venue)}</div>`;
    } else if (sport === 'nfl') {
      body.innerHTML = (g.boxTeams || []).map((bt) => `
        <div style="margin-bottom:20px;">
          <div class="panel-title" style="margin-bottom:8px;">${esc(bt.team.name)}</div>
          ${bt.categories.map((cat) => `<div class="dim" style="font-size:0.72rem;text-transform:uppercase;margin:8px 0 4px;">${esc(cat.label)}</div><div class="table-wrap"><table class="tbl"><thead><tr><th>Player</th>${cat.keys.map((k) => `<th class="num">${esc(k)}</th>`).join('')}</tr></thead><tbody>${cat.athletes.map((at) => `<tr><td>${esc(at.shortName)}</td>${at.stats.map((s) => `<td class="num">${esc(s)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`).join('')}
        </div>
      `).join('') || `<div class="empty">Box score populates at kickoff · ${esc(g.venue)}</div>`;
    } else {
      // Football match summary
      const statsHtml = (g.teamStats || []).length === 2 ? `
        <div class="grid-2" style="margin-bottom:16px;">
          ${g.teamStats.map((ts) => `<div class="metric"><div class="metric-label">${esc(ts.name)}</div><div class="mono" style="margin-top:6px;">Poss ${esc(ts.possession)}% · Shots ${esc(ts.shots)} (${esc(ts.shotsOnTarget)} OT)</div><div class="metric-sub">Corners ${esc(ts.corners)} · Fouls ${esc(ts.fouls)} · YC ${esc(ts.yellowCards)}</div></div>`).join('')}
        </div>` : '';
      const eventsHtml = (g.keyEvents || []).length ? `<div class="panel-title" style="margin-bottom:8px;">Key Match Events</div><div class="list-rows" style="margin-bottom:16px;">${g.keyEvents.map((e) => `<div class="row-item"><span class="mono accent" style="width:46px;">${esc(e.clock)}</span><div class="row-main"><div class="row-title">${esc(e.text || e.type)}</div></div></div>`).join('')}</div>` : '';
      const lineupsHtml = (g.rosters || []).length ? `<div class="grid-2">${g.rosters.map((r) => `<div><div class="panel-title" style="margin-bottom:6px;">${esc(r.teamName)} ${r.formation ? `(${esc(r.formation)})` : ''}</div><div class="list-rows">${r.starters.map((p) => `<div class="row-item" style="padding:6px 2px;"><span>${esc(p.name)}</span><span class="dim mono">#${esc(p.jersey)} ${esc(p.pos)}</span></div>`).join('')}</div></div>`).join('')}</div>` : '';
      body.innerHTML = (statsHtml || eventsHtml || lineupsHtml) ? `${statsHtml}${eventsHtml}${lineupsHtml}` : `<div class="empty">Match stats &amp; lineups populate near kickoff · ${esc(g.venue)}</div>`;
    }
  } catch (err) {
    body.innerHTML = `<div class="empty">Unable to load match details (${esc(err.message)}).</div>`;
  }
}

// ---------- SWIPEABLE HIGHLIGHT REELS DECK (AUTOPLAY NEXT + SWIPE UP/DOWN/LEFT/RIGHT) ----------
const REEL_AUTOPLAY_KEY = 'sportshub_reel_autoplay_v1';
const VIDEO_DECK = {
  list: [],
  idx: 0,
  autoplay: (() => {
    try { return localStorage.getItem(REEL_AUTOPLAY_KEY) !== '0'; } catch { return true; }
  })(),
  ytPlayer: null,
  ytApiPromise: null,
  autoTimer: null,
  autoInterval: null
};

function loadYouTubeIframeApi() {
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
  if (VIDEO_DECK.ytApiPromise) return VIDEO_DECK.ytApiPromise;
  VIDEO_DECK.ytApiPromise = new Promise((resolve) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prev === 'function') prev();
      resolve(window.YT);
    };
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    tag.async = true;
    tag.onerror = () => resolve(null);
    document.head.appendChild(tag);
    // Fallback timeout so playback never hangs if YT API script is slow/blocked
    setTimeout(() => resolve(window.YT && window.YT.Player ? window.YT : null), 3500);
  });
  return VIDEO_DECK.ytApiPromise;
}

function clearReelTimers() {
  if (VIDEO_DECK.autoTimer) { clearTimeout(VIDEO_DECK.autoTimer); VIDEO_DECK.autoTimer = null; }
  if (VIDEO_DECK.autoInterval) { clearInterval(VIDEO_DECK.autoInterval); VIDEO_DECK.autoInterval = null; }
  const toast = document.getElementById('reelAutoToast');
  if (toast) toast.remove();
}

function destroyReelPlayer() {
  clearReelTimers();
  if (VIDEO_DECK.ytPlayer) {
    try { VIDEO_DECK.ytPlayer.destroy(); } catch { /* ignore */ }
    VIDEO_DECK.ytPlayer = null;
  }
}

function closeVideoModal() {
  destroyReelPlayer();
  document.getElementById('videoModal').classList.add('hidden');
  document.getElementById('videoModalBody').innerHTML = '';
  const cnt = document.getElementById('videoDeckCounter');
  if (cnt) cnt.textContent = '';
}

function startReelAutoAdvance() {
  clearReelTimers();
  if (!VIDEO_DECK.autoplay || VIDEO_DECK.idx >= VIDEO_DECK.list.length - 1) return;
  const wrap = document.querySelector('#videoModalBody .reel-player-wrap');
  if (!wrap) return;
  let secs = 2;
  const toast = document.createElement('div');
  toast.id = 'reelAutoToast';
  toast.className = 'reel-auto-toast';
  const renderToast = () => {
    toast.innerHTML = `<span>Up next in ${secs}s…</span><button class="quiet-btn" style="padding:2px 8px;" onclick="nextVideo()">Play now</button><button class="quiet-btn" style="padding:2px 8px;" onclick="cancelReelAutoAdvance()">Stay</button>`;
  };
  renderToast();
  wrap.appendChild(toast);
  VIDEO_DECK.autoInterval = setInterval(() => {
    secs -= 1;
    if (secs > 0) renderToast();
  }, 1000);
  VIDEO_DECK.autoTimer = setTimeout(() => {
    clearReelTimers();
    nextVideo();
  }, 2000);
}

function bindReelSwipe(el) {
  if (!el) return;
  let sx = 0, sy = 0, active = false;
  el.addEventListener('touchstart', (e) => {
    if (!e.touches || e.touches.length !== 1) return;
    if (e.target.closest('button, a, select, input')) return;
    sx = e.touches[0].clientX;
    sy = e.touches[0].clientY;
    active = true;
  }, { passive: true });

  el.addEventListener('touchend', (e) => {
    if (!active || !e.changedTouches || !e.changedTouches.length) return;
    active = false;
    const dx = e.changedTouches[0].clientX - sx;
    const dy = e.changedTouches[0].clientY - sy;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);
    // Swipe up or swipe left -> Next highlight; Swipe down or swipe right -> Previous highlight
    if (absY >= 44 && absY >= absX) {
      if (dy < 0) nextVideo();
      else prevVideo();
    } else if (absX >= 52 && absX > absY) {
      if (dx < 0) nextVideo();
      else prevVideo();
    }
  }, { passive: true });
}

function mountReelPlayer(v) {
  const wrap = document.getElementById('reelPlayerWrap');
  if (!wrap) return;
  if (v.externalOnly) {
    wrap.innerHTML = `
      <div class="reel-ext-card">
        ${v.thumbnail ? `<img src="${esc(v.thumbnail)}" alt="" />` : ''}
        <div class="reel-ext-overlay">
          <span class="tag tag-accent">${esc(v.sourceBadge || v.channel)} Official</span>
          <div style="font-size:0.94rem;font-weight:600;line-height:1.35;">${esc(v.title)}</div>
          <a class="reel-ext-cta" href="${esc(v.url)}" target="_blank" rel="noopener" onclick="trackWatchClick('${esc(v.sourceBadge || v.channel)}','${esc(v.teamKey || APP.team)}')">▶ Watch on ${esc(v.channel)} ↗</a>
          <div class="dim" style="font-size:0.72rem;">Official ${esc(v.channel)} highlights play on their portal · swipe for next clip</div>
        </div>
      </div>
    `;
    return;
  }

  wrap.innerHTML = `<div id="ytDeckPlayer"></div>`;
  const expectedIdx = VIDEO_DECK.idx;
  loadYouTubeIframeApi().then((YT) => {
    if (VIDEO_DECK.idx !== expectedIdx || document.getElementById('videoModal').classList.contains('hidden')) return;
    if (YT && YT.Player) {
      try {
        VIDEO_DECK.ytPlayer = new YT.Player('ytDeckPlayer', {
          videoId: v.videoId,
          playerVars: { autoplay: 1, rel: 0, playsinline: 1, modestbranding: 1, origin: location.origin },
          events: {
            onStateChange: (ev) => {
              if (ev.data === 0) startReelAutoAdvance();
              else if (ev.data === 1) clearReelTimers();
            },
            onError: () => {
              const target = document.getElementById('reelPlayerWrap');
              if (!target) return;
              target.innerHTML = `
                <div class="reel-ext-card">
                  ${v.thumbnail ? `<img src="${esc(v.thumbnail)}" alt="" />` : ''}
                  <div class="reel-ext-overlay">
                    <div style="font-size:0.86rem;font-weight:600;">This broadcaster restricts inline playback</div>
                    <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;">
                      <a class="reel-ext-cta" href="${esc(v.url || `https://www.youtube.com/watch?v=${v.videoId}`)}" target="_blank" rel="noopener">▶ Open on YouTube ↗</a>
                      ${VIDEO_DECK.idx < VIDEO_DECK.list.length - 1 ? `<button class="reel-nav-btn" onclick="nextVideo()">Next Highlight ›</button>` : ''}
                    </div>
                  </div>
                </div>
              `;
            }
          }
        });
        return;
      } catch { /* fall through to iframe */ }
    }
    const target = document.getElementById('reelPlayerWrap');
    if (target) {
      target.innerHTML = `<iframe src="https://www.youtube.com/embed/${encodeURIComponent(v.videoId)}?autoplay=1&rel=0&playsinline=1" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>`;
    }
  });
}

function renderReelDeck(slideDir = '') {
  const v = VIDEO_DECK.list[VIDEO_DECK.idx];
  if (!v) return;
  destroyReelPlayer();

  const total = VIDEO_DECK.list.length;
  const hasPrev = VIDEO_DECK.idx > 0;
  const hasNext = VIDEO_DECK.idx < total - 1;
  const nextItem = hasNext ? VIDEO_DECK.list[VIDEO_DECK.idx + 1] : null;

  document.getElementById('videoModalTitle').textContent = v.title || 'Highlight';
  const cnt = document.getElementById('videoDeckCounter');
  if (cnt) cnt.textContent = total > 1 ? `${VIDEO_DECK.idx + 1} / ${total}` : '';

  const slideCls = slideDir === 'up' ? 'slide-up' : (slideDir === 'down' ? 'slide-down' : '');
  const body = document.getElementById('videoModalBody');
  body.innerHTML = `
    <div class="reel-stage ${slideCls}" id="reelStage">
      <div class="reel-player-wrap" id="reelPlayerWrap"></div>
      <div class="reel-swipe-surface" id="reelSwipeSurface">
        <div class="reel-grip" aria-hidden="true"></div>
        <div class="reel-meta-row">
          <div class="reel-channel">
            ${v.teamLabel ? `<span class="tag">${esc(v.teamLabel)}</span>` : ''}
            <strong>${esc(v.channel)}</strong>
            <span>·</span>
            <span>${esc(v.publishedLabel || fmtRel(v.publishedAt))}</span>
            ${v.views ? `<span>·</span><span>${esc(v.views)}</span>` : ''}
          </div>
          <a class="quiet-btn" style="padding:3px 9px;font-size:0.71rem;" href="${esc(v.url || `https://www.youtube.com/watch?v=${v.videoId}`)}" target="_blank" rel="noopener">Open ↗</a>
        </div>
        ${total > 1 ? `
          <div class="reel-nav-row">
            <div class="reel-nav-btns">
              <button class="reel-nav-btn" id="reelPrevBtn" onclick="prevVideo()" ${hasPrev ? '' : 'disabled'}>‹ Prev</button>
              <button class="reel-nav-btn" id="reelNextBtn" onclick="nextVideo()" ${hasNext ? '' : 'disabled'}>Next ›</button>
            </div>
            <span class="reel-swipe-hint hide-xs">Swipe ↑↓ or ←→</span>
            <button class="quiet-btn ${VIDEO_DECK.autoplay ? 'teams-pick-btn' : ''}" id="reelAutoBtn" onclick="toggleReelAutoplay()" title="Autoplay next highlight when current ends">Autoplay: ${VIDEO_DECK.autoplay ? 'ON' : 'OFF'}</button>
          </div>
        ` : ''}
        ${nextItem ? `
          <div class="reel-upnext" onclick="nextVideo()">
            <img src="${esc(nextItem.thumbnail)}" alt="" />
            <div class="reel-upnext-body">
              <div class="reel-upnext-kicker">Up Next · ${esc(nextItem.channel)}</div>
              <div class="reel-upnext-title">${esc(nextItem.title)}</div>
            </div>
            <span class="dim" style="font-size:0.9rem;">›</span>
          </div>
        ` : ''}
      </div>
    </div>
  `;

  document.getElementById('videoModal').classList.remove('hidden');
  mountReelPlayer(v);
  bindReelSwipe(document.getElementById('reelSwipeSurface'));
  bindReelSwipe(document.querySelector('#videoModal .modal-head'));
}

function openVideoAt(idx) {
  const list = Array.isArray(APP.videoPlaylist) && APP.videoPlaylist.length ? APP.videoPlaylist : [];
  if (!list.length) return;
  VIDEO_DECK.list = list;
  VIDEO_DECK.idx = Math.max(0, Math.min(list.length - 1, Number(idx) || 0));
  renderReelDeck('');
}

function openVideo(videoId, titleText) {
  const list = Array.isArray(APP.videoPlaylist) ? APP.videoPlaylist : [];
  const foundIdx = list.findIndex((v) => v.videoId === videoId);
  if (foundIdx >= 0) {
    openVideoAt(foundIdx);
    return;
  }
  VIDEO_DECK.list = [{ videoId, title: titleText || 'Highlight', channel: 'YouTube', url: `https://www.youtube.com/watch?v=${videoId}` }];
  VIDEO_DECK.idx = 0;
  renderReelDeck('');
}

function nextVideo() {
  if (VIDEO_DECK.idx >= VIDEO_DECK.list.length - 1) return;
  VIDEO_DECK.idx += 1;
  renderReelDeck('up');
}

function prevVideo() {
  if (VIDEO_DECK.idx <= 0) return;
  VIDEO_DECK.idx -= 1;
  renderReelDeck('down');
}

function toggleReelAutoplay() {
  VIDEO_DECK.autoplay = !VIDEO_DECK.autoplay;
  try { localStorage.setItem(REEL_AUTOPLAY_KEY, VIDEO_DECK.autoplay ? '1' : '0'); } catch { /* ignore */ }
  const btn = document.getElementById('reelAutoBtn');
  if (btn) {
    btn.textContent = `Autoplay: ${VIDEO_DECK.autoplay ? 'ON' : 'OFF'}`;
    btn.classList.toggle('teams-pick-btn', VIDEO_DECK.autoplay);
  }
  if (!VIDEO_DECK.autoplay) clearReelTimers();
}

function cancelReelAutoAdvance() {
  clearReelTimers();
}

function openTeamVideos(teamKey) {
  if (!teamKey) return;
  APP.team = teamKey;
  APP.tab = 'media';
  APP.ui.mediaMode = 'videos';
  renderCurrent();
  fetchForCurrent(false);
  trackEvent('view', { team: APP.team, tab: APP.tab });
}

window.openVideoAt = openVideoAt;
window.nextVideo = nextVideo;
window.prevVideo = prevVideo;
window.toggleReelAutoplay = toggleReelAutoplay;
window.cancelReelAutoAdvance = cancelReelAutoAdvance;
window.openTeamVideos = openTeamVideos;

// ---------- AUDIO PLAYER ----------
const audioEl = document.getElementById('audioEl');
const POD_SPEED_KEY = 'sportshub_pod_speed_v1';
const ALLOWED_POD_SPEEDS = [1, 1.25, 1.5, 1.75, 2];
let podSpeed = (() => {
  try {
    const saved = Number(localStorage.getItem(POD_SPEED_KEY));
    if (ALLOWED_POD_SPEEDS.includes(saved)) return saved;
  } catch { /* ignore */ }
  return 1;
})();
const audioSpeedEl = document.getElementById('audioSpeed');
if (audioSpeedEl) audioSpeedEl.value = String(podSpeed);
audioEl.playbackRate = podSpeed;

function playPod(teamKey, kind, idx, seekSec = 0) {
  const data = APP.cache[`${teamKey}_podcasts`];
  if (!data) return;
  const list = kind === 'national' ? data.nationalMentions : (data.pistonsEpisodes || data.teamEpisodes || []);
  const ep = list?.[idx];
  if (!ep || !ep.audioUrl) { if (ep?.link) window.open(ep.link, '_blank', 'noopener'); return; }
  document.getElementById('audioDock').classList.remove('hidden');
  document.getElementById('audioArt').src = ep.artwork || '';
  document.getElementById('audioShow').textContent = ep.showName + (seekSec > 0 ? ` · ${fmtSec(seekSec)}` : '');
  document.getElementById('audioTitle').textContent = ep.title;
  const go = () => {
    audioEl.playbackRate = podSpeed;
    if (seekSec > 0) audioEl.currentTime = seekSec;
    audioEl.play().catch(() => {});
  };
  if (audioEl.src !== ep.audioUrl) {
    audioEl.src = ep.audioUrl;
    audioEl.addEventListener('loadedmetadata', go, { once: true });
    audioEl.load();
  } else {
    go();
  }
  trackEvent('podcast_play', { team: teamKey });
}

audioEl.addEventListener('play', () => {
  audioEl.playbackRate = podSpeed;
  document.getElementById('audioPlayPause').textContent = '⏸';
});
audioEl.addEventListener('pause', () => { document.getElementById('audioPlayPause').textContent = '▶'; });
audioEl.addEventListener('timeupdate', () => {
  document.getElementById('audioCur').textContent = fmtSec(audioEl.currentTime);
  document.getElementById('audioDur').textContent = audioEl.duration ? fmtSec(audioEl.duration) : '—';
  if (audioEl.duration) document.getElementById('audioSeek').value = Math.floor((audioEl.currentTime / audioEl.duration) * 1000);
});
document.getElementById('audioPlayPause').addEventListener('click', () => audioEl.paused ? audioEl.play().catch(() => {}) : audioEl.pause());
document.getElementById('audioBack15').addEventListener('click', () => { audioEl.currentTime = Math.max(0, audioEl.currentTime - 15); });
document.getElementById('audioFwd15').addEventListener('click', () => { audioEl.currentTime = Math.min(audioEl.duration || 99999, audioEl.currentTime + 15); });
if (audioSpeedEl) {
  audioSpeedEl.addEventListener('change', () => {
    const next = Number(audioSpeedEl.value);
    podSpeed = ALLOWED_POD_SPEEDS.includes(next) ? next : 1;
    audioEl.playbackRate = podSpeed;
    try { localStorage.setItem(POD_SPEED_KEY, String(podSpeed)); } catch { /* ignore */ }
  });
}
document.getElementById('audioSeek').addEventListener('input', (e) => { if (audioEl.duration) audioEl.currentTime = (Number(e.target.value) / 1000) * audioEl.duration; });
document.getElementById('audioClose').addEventListener('click', () => { audioEl.pause(); document.getElementById('audioDock').classList.add('hidden'); });

// ---------- CLIENT SWR CACHE, PROGRESSIVE LOADER & PREFETCH ENGINE ----------
const CLIENT_TTL_MS = 60 * 1000;
const LS_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const LS_PREFIX = 'sportshub_c4_';
const cacheTimes = {};
const clientInflight = new Map();

const ROUTE_MAP = {
  hub: { overview: [['hub', '/api/hub']] },
  pistons: {
    overview: [['pistons_overview', '/api/overview']],
    games: [['pistons_games', '/api/schedule']],
    standings: [['pistons_standings', '/api/standings']],
    markets: [['pistons_markets', '/api/markets']],
    stats: [['pistons_roster', '/api/roster']],
    media: [['pistons_videos', '/api/videos'], ['pistons_podcasts', '/api/podcasts']],
    buzz: [['pistons_news', '/api/news'], ['pistons_socials', '/api/socials']],
    cap: [['pistons_cap', '/api/cap']]
  },
  warriors: {
    overview: [['warriors_overview', '/api/warriors/overview']],
    games: [['warriors_games', '/api/warriors/schedule']],
    standings: [['warriors_standings', '/api/warriors/standings']],
    markets: [['warriors_markets', '/api/warriors/markets']],
    stats: [['warriors_roster', '/api/warriors/roster']],
    media: [['warriors_videos', '/api/warriors/videos'], ['warriors_podcasts', '/api/warriors/podcasts']],
    buzz: [['warriors_news', '/api/warriors/news'], ['warriors_socials', '/api/warriors/socials']],
    cap: [['warriors_cap', '/api/warriors/cap']]
  },
  lions: {
    overview: [['lions_overview', '/api/lions/overview']],
    games: [['lions_games', '/api/lions/schedule']],
    standings: [['lions_standings', '/api/lions/standings']],
    markets: [['lions_markets', '/api/lions/markets']],
    stats: [['lions_roster', '/api/lions/roster']],
    media: [['lions_videos', '/api/lions/videos'], ['lions_podcasts', '/api/lions/podcasts']],
    buzz: [['lions_news', '/api/lions/news'], ['lions_socials', '/api/lions/socials']],
    cap: [['lions_cap', '/api/lions/cap']]
  },
  niners: {
    overview: [['niners_overview', '/api/niners/overview']],
    games: [['niners_games', '/api/niners/schedule']],
    standings: [['niners_standings', '/api/niners/standings']],
    markets: [['niners_markets', '/api/niners/markets']],
    stats: [['niners_roster', '/api/niners/roster']],
    media: [['niners_videos', '/api/niners/videos'], ['niners_podcasts', '/api/niners/podcasts']],
    buzz: [['niners_news', '/api/niners/news'], ['niners_socials', '/api/niners/socials']],
    cap: [['niners_cap', '/api/niners/cap']]
  },
  manutd: {
    overview: [['manutd_overview', '/api/manutd/overview']],
    games: [['manutd_overview', '/api/manutd/overview']],
    standings: [['manutd_overview', '/api/manutd/overview']],
    markets: [['manutd_markets', '/api/manutd/markets']],
    stats: [['manutd_roster', '/api/manutd/roster']],
    media: [['manutd_videos', '/api/manutd/videos'], ['manutd_podcasts', '/api/manutd/podcasts']],
    buzz: [['manutd_news', '/api/manutd/news'], ['manutd_socials', '/api/manutd/socials']],
    cap: [['manutd_cap', '/api/manutd/cap']]
  },
  india: {
    overview: [['india_overview', '/api/india/overview']],
    games: [['india_overview', '/api/india/overview']],
    standings: [['india_overview', '/api/india/overview']],
    markets: [['india_markets', '/api/india/markets']],
    stats: [['india_overview', '/api/india/overview']],
    media: [['india_videos', '/api/india/videos'], ['india_podcasts', '/api/india/podcasts']],
    buzz: [['india_news', '/api/india/news'], ['india_socials', '/api/india/socials']],
    cap: [['india_overview', '/api/india/overview']]
  },
  srh: {
    overview: [['srh_overview', '/api/srh/overview']],
    games: [['srh_overview', '/api/srh/overview']],
    standings: [['srh_overview', '/api/srh/overview']],
    markets: [['srh_markets', '/api/srh/markets']],
    stats: [['srh_overview', '/api/srh/overview']],
    media: [['srh_videos', '/api/srh/videos'], ['srh_podcasts', '/api/srh/podcasts']],
    buzz: [['srh_news', '/api/srh/news'], ['srh_socials', '/api/srh/socials']],
    cap: [['srh_overview', '/api/srh/overview']]
  }
};

function isUsefulClientPayload(key, data) {
  if (!data || typeof data !== 'object') return false;
  if (key.endsWith('_news')) return Array.isArray(data.articles) && data.articles.length > 0;
  if (key.endsWith('_videos')) return Array.isArray(data.videos) && data.videos.length > 0;
  if (key.endsWith('_podcasts')) {
    return ((data.pistonsEpisodes?.length || 0) + (data.teamEpisodes?.length || 0) + (data.nationalMentions?.length || 0)) > 0;
  }
  if (key.endsWith('_socials')) {
    return (Array.isArray(data.reddit) && data.reddit.length > 0) || (Array.isArray(data.beatWire) && data.beatWire.length > 0);
  }
  if (key === 'hub') return Boolean(data.teams && Object.keys(data.teams).length > 0) && Array.isArray(data.news) && data.news.length > 0;
  if (key.startsWith('hub_')) return Boolean(data.teams && Object.keys(data.teams).length > 0);
  return true;
}

function hydrateClientCache() {
  try {
    const now = Date.now();
    // Snapshot keys first so removals never skip subsequent indices; also purge obsolete c1–c3 caches
    const keys = Object.keys(localStorage);
    for (const k of keys) {
      if (/^sportshub_c[1-3]_/.test(k)) {
        localStorage.removeItem(k);
        continue;
      }
      if (!k.startsWith(LS_PREFIX)) continue;
      const raw = localStorage.getItem(k);
      if (!raw) continue;
      let parsed = null;
      try { parsed = JSON.parse(raw); } catch { /* corrupt entry */ }
      const key = k.slice(LS_PREFIX.length);
      if (parsed && parsed.data && (now - (parsed.ts || 0)) < LS_MAX_AGE_MS && isUsefulClientPayload(key, parsed.data)) {
        APP.cache[key] = parsed.data;
        cacheTimes[key] = parsed.ts || 0;
      } else {
        localStorage.removeItem(k);
      }
    }
  } catch { /* ignore storage quota/privacy mode */ }
}

function saveClientCache(key, data) {
  if (!isUsefulClientPayload(key, data)) return;
  try {
    const serialized = JSON.stringify({ ts: Date.now(), data });
    if (serialized.length < 320000) localStorage.setItem(LS_PREFIX + key, serialized);
  } catch { /* ignore quota */ }
}

function loadEndpoint(key, url, { force = false, silent = false, expectedTeam = null, expectedTab = null } = {}) {
  const now = Date.now();
  const hasData = Boolean(APP.cache[key]);
  const isFresh = hasData && isUsefulClientPayload(key, APP.cache[key]) && (now - (cacheTimes[key] || 0)) < CLIENT_TTL_MS;
  if (!force && isFresh) return Promise.resolve(APP.cache[key]);

  if (!force && clientInflight.has(key)) {
    const existing = clientInflight.get(key);
    if (!silent) {
      return existing.then((data) => {
        if (!expectedTeam || (APP.team === expectedTeam && (expectedTeam === 'hub' || APP.tab === expectedTab))) {
          renderCurrent();
        }
        return data;
      });
    }
    return existing;
  }

  const boot = (!force && window.__bootFetch && window.__bootFetch.url === url) ? window.__bootFetch : null;
  if (boot) window.__bootFetch = null;
  const fetchPromise = boot
    ? boot.promise.then((d) => (d !== null ? d : apiGet(url, false)))
    : apiGet(url, force);

  const req = fetchPromise.then((data) => {
    if (isUsefulClientPayload(key, data) || !APP.cache[key]) {
      APP.cache[key] = data;
      cacheTimes[key] = isUsefulClientPayload(key, data) ? Date.now() : 0;
      saveClientCache(key, data);
    }
    if (!silent && (!expectedTeam || (APP.team === expectedTeam && APP.tab === expectedTab))) {
      renderCurrent();
    }
    return data;
  }).catch((err) => {
    if (!silent) console.warn('Fetch warning:', key, err.message);
    return APP.cache[key] || null;
  }).finally(() => {
    clientInflight.delete(key);
  });

  clientInflight.set(key, req);
  return req;
}

function getAllPairsFor(team, tab) {
  if (team === 'hub') {
    const hubKey = getHubCacheKey();
    const qs = isCustomLineup() ? `?teams=${encodeURIComponent(APP.myTeams.join(','))}` : '';
    if (tab === 'media') {
      return [
        [`${hubKey}_videos`, `/api/hub/videos${qs}`],
        [`${hubKey}_podcasts`, `/api/hub/podcasts${qs}`]
      ];
    }
    return [[hubKey, `/api/hub${qs}`]];
  }
  const map = ROUTE_MAP[team];
  if (map) return map[tab] || [];
  // Dynamic catalog team routes (/api/team/:key/*)
  const enc = encodeURIComponent(team);
  if (tab === 'overview' || tab === 'games' || tab === 'standings') return [[`${team}_overview`, `/api/team/${enc}/overview`]];
  if (tab === 'markets') return [[`${team}_markets`, `/api/team/${enc}/markets`]];
  if (tab === 'stats') return [[`${team}_roster`, `/api/team/${enc}/roster`]];
  if (tab === 'media') return [[`${team}_videos`, `/api/team/${enc}/videos`], [`${team}_podcasts`, `/api/team/${enc}/podcasts`]];
  if (tab === 'buzz') return [[`${team}_news`, `/api/team/${enc}/news`], [`${team}_socials`, `/api/team/${enc}/socials`]];
  return [[`${team}_overview`, `/api/team/${enc}/overview`]];
}

// Fetch only the currently visible submode (Highlights vs Podcasts, News vs Socials) so heavy RSS feeds don't block paint
function getPairsFor(team, tab) {
  const pairs = getAllPairsFor(team, tab);
  if (tab === 'media' && pairs.length === 2) {
    return [APP.ui.mediaMode === 'podcasts' ? pairs[1] : pairs[0]];
  }
  if (tab === 'buzz' && pairs.length === 2) {
    return [APP.ui.buzzMode === 'news' ? pairs[0] : pairs[1]];
  }
  return pairs;
}

function prefetchRoute(team, tab = 'overview') {
  for (const [key, url] of getPairsFor(team, tab)) {
    loadEndpoint(key, url, { silent: true });
  }
}

let idleTimers = [];
function cancelIdlePrefetch() {
  for (const id of idleTimers) clearTimeout(id);
  idleTimers = [];
}

function scheduleIdlePrefetch() {
  cancelIdlePrefetch();
  const team = APP.team;
  const tab = APP.tab;
  const runAt = (ms, fn) => {
    idleTimers.push(setTimeout(() => {
      if (document.visibilityState !== 'visible' || APP.team !== team || APP.tab !== tab) return;
      fn();
    }, ms));
  };

  if (tab === 'media' || tab === 'buzz') {
    // Gently warm the sibling submode (e.g. Podcasts after Highlights finishes) without competing with active render
    const allPairs = getAllPairsFor(team, tab);
    if (allPairs.length === 2) {
      const sibling = tab === 'media'
        ? (APP.ui.mediaMode === 'podcasts' ? allPairs[0] : allPairs[1])
        : (APP.ui.buzzMode === 'news' ? allPairs[1] : allPairs[0]);
      runAt(1200, () => loadEndpoint(sibling[0], sibling[1], { silent: true }));
    }
    return;
  }

  if (team === 'hub') {
    // Gently warm only top 2 teams (hover/touch prefetch covers all others on demand without saturating the server)
    APP.myTeams.slice(0, 2).forEach((t, idx) => {
      runAt(900 + idx * 1200, () => prefetchRoute(t, 'overview'));
    });
  } else {
    const nextTab = tab === 'games' ? 'stats' : 'games';
    runAt(900, () => prefetchRoute(team, nextTab));
  }
}

// ---------- ROUTER & PROGRESSIVE RENDER ----------
function renderHubVideos() {
  const hubKey = getHubCacheKey();
  return renderSharedMedia(APP.cache[`${hubKey}_videos`], APP.cache[`${hubKey}_podcasts`], 'hub', {
    isHub: true,
    podCachePrefix: hubKey
  });
}

function renderCurrent() {
  syncHeader();
  const root = document.getElementById('appRoot');
  if (APP.team === 'hub') root.innerHTML = APP.tab === 'media' ? renderHubVideos() : renderHub();
  else if (APP.team === 'pistons') root.innerHTML = renderNbaTeam('pistons', APP.tab);
  else if (APP.team === 'warriors') root.innerHTML = renderNbaTeam('warriors', APP.tab);
  else if (APP.team === 'lions') root.innerHTML = renderNflTeam('lions', APP.tab);
  else if (APP.team === 'niners') root.innerHTML = renderNflTeam('niners', APP.tab);
  else if (APP.team === 'manutd' && window.renderManUtd) root.innerHTML = window.renderManUtd(APP.tab);
  else if (APP.team === 'india' && window.renderIndia) root.innerHTML = window.renderIndia(APP.tab);
  else if (APP.team === 'srh' && window.renderSrh) root.innerHTML = window.renderSrh(APP.tab);
  else {
    const meta = getTeamMeta(APP.team);
    if (meta.sport === 'nba') root.innerHTML = renderNbaTeam(APP.team, APP.tab);
    else if (meta.sport === 'nfl') root.innerHTML = renderNflTeam(APP.team, APP.tab);
    else if (meta.sport === 'cricket' && window.renderDynamicCricket) root.innerHTML = window.renderDynamicCricket(APP.team, meta, APP.tab);
    else if (window.renderDynamicSoccer) root.innerHTML = window.renderDynamicSoccer(APP.team, meta, APP.tab);
  }
  startCountdowns();
}

async function fetchForCurrent(force = false) {
  cancelIdlePrefetch();
  const t = APP.team, tab = APP.tab;
  const pairs = getPairsFor(t, tab);
  const tasks = pairs.map(([key, url]) =>
    loadEndpoint(key, url, { force, silent: false, expectedTeam: t, expectedTab: tab })
  );
  await Promise.allSettled(tasks);
  if (APP.team === t && APP.tab === tab) scheduleIdlePrefetch();
}

function goTeam(team) {
  cancelIdlePrefetch();
  APP.team = team;
  APP.tab = 'overview';
  const meta = getTeamMeta(team);
  if (team === 'warriors' || (meta.sport === 'nba' && meta.conference === 'west')) APP.ui.conf = 'west';
  else if (team === 'pistons' || meta.sport === 'nba') APP.ui.conf = 'east';
  else if (meta.sport === 'nfl' && meta.conference === 'afc') APP.ui.conf = 'afc';
  else APP.ui.conf = 'nfc';
  APP.ui.marketGameId = null;
  APP.ui.videoCat = 'all';
  APP.ui.videoPlayer = '';
  APP.ui.search = '';
  renderCurrent();
  fetchForCurrent(false);
  trackEvent('view', { team: APP.team, tab: APP.tab });
}

function goTab(tab) {
  cancelIdlePrefetch();
  APP.tab = tab;
  renderCurrent();
  fetchForCurrent(false);
  trackEvent('view', { team: APP.team, tab: APP.tab });
}

// Global handlers
window.goTeam = goTeam;
window.goTab = goTab;
window.openBox = openBox;
window.openVideo = openVideo;
window.playPod = playPod;
window.setHubSched = (m) => { APP.ui.hubSchedMode = m; APP.ui.hubSchedExpanded = false; renderCurrent(); };
window.toggleHubSchedExpand = () => { APP.ui.hubSchedExpanded = !APP.ui.hubSchedExpanded; renderCurrent(); };
window.setHubVideoTeam = (k) => { APP.ui.hubVideoTeam = k; renderCurrent(); };
window.setGamesMode = (m) => { APP.ui.gamesMode = m; renderCurrent(); };
window.setHubNews = (k) => { APP.ui.hubNewsFilter = k; renderCurrent(); };
window.setConf = (c) => { APP.ui.conf = c; renderCurrent(); };
window.setMarketGame = (id) => { APP.ui.marketGameId = id; renderCurrent(); };
window.setMarketMetric = (m) => { APP.ui.marketMetric = m; renderCurrent(); };
window.setPistonsStatMode = (m) => { APP.ui.pistonsStatMode = m; renderCurrent(); };
window.sortPistons = (k) => {
  if (APP.ui.pistonsSortKey === k) APP.ui.pistonsSortDir = APP.ui.pistonsSortDir === 'desc' ? 'asc' : 'desc';
  else { APP.ui.pistonsSortKey = k; APP.ui.pistonsSortDir = k === 'name' ? 'asc' : 'desc'; }
  renderCurrent();
};
window.setLionsStat = (c) => { APP.ui.lionsStatCat = c; renderCurrent(); };
window.setMediaMode = (m) => { APP.ui.mediaMode = m; renderCurrent(); fetchForCurrent(false); };
window.setVideoCat = (c) => { APP.ui.videoCat = c; renderCurrent(); };
window.setVideoPlayer = (p) => { APP.ui.videoPlayer = p; renderCurrent(); };
window.setBuzzMode = (m) => { APP.ui.buzzMode = m; renderCurrent(); fetchForCurrent(false); };
window.setRedditCat = (c) => { APP.ui.redditCat = c; renderCurrent(); };
window.setSearch = (q) => { APP.ui.search = q; renderCurrent(); };
window.toggleCalc = (k) => { APP.ui.calcSelected.has(k) ? APP.ui.calcSelected.delete(k) : APP.ui.calcSelected.add(k); renderCurrent(); };
window.clearCalc = () => { APP.ui.calcSelected.clear(); renderCurrent(); };

// ---------- MY TEAMS PICKER MODAL (10 LEAGUES, 200+ TEAMS) ----------
function renderTeamsModal() {
  const body = document.getElementById('teamsModalBody');
  if (!body) return;
  if (!APP.catalog || !APP.catalog.teams?.length) {
    body.innerHTML = `<div class="skel-msg">Loading 200+ teams across NBA, NFL, Premier League, La Liga, Serie A, Bundesliga, Ligue 1, MLS &amp; Cricket…</div>`;
    return;
  }
  const draft = APP.ui.pickerDraft || [...APP.myTeams];
  const draftSet = new Set(draft);
  const lgFilter = APP.ui.pickerLeague || 'all';
  const q = (APP.ui.pickerQuery || '').trim().toLowerCase();

  const chipsHtml = draft.map((k) => {
    const m = getTeamMeta(k);
    return `<button class="picker-chip" onclick="togglePickTeam('${esc(k)}')" title="Remove ${esc(m.shortName || m.name)}">${m.logo ? `<img src="${esc(m.logo)}" alt=""/>` : ''}<span>${esc(m.shortName || m.name)}</span><span class="dim">×</span></button>`;
  }).join('') || `<span class="dim" style="font-size:0.78rem;">Select at least 1 team below</span>`;

  const leagues = [{ id: 'all', name: 'All' }, ...(APP.catalog.leagues || [])];
  const leaguePills = leagues.map((l) =>
    `<button class="seg-btn ${lgFilter === l.id ? 'active' : ''}" onclick="setPickerLeague('${esc(l.id)}')">${esc(l.name)}</button>`
  ).join('');

  const filtered = (APP.catalog.teams || []).filter((t) => {
    if (q) return `${t.name} ${t.shortName} ${t.abbr} ${t.leagueName}`.toLowerCase().includes(q);
    if (lgFilter !== 'all' && t.league !== lgFilter) return false;
    return true;
  });

  const gridHtml = filtered.slice(0, 80).map((t) => {
    const sel = draftSet.has(t.key);
    const logo = t.logo
      ? crestHtml(t.logo, 'xs')
      : `<span class="opp-emblem" style="width:20px;height:20px;font-size:0.62rem;">${esc(t.abbr)}</span>`;
    return `
      <button class="picker-item ${sel ? 'selected' : ''}" onclick="togglePickTeam('${esc(t.key)}')">
        <div class="picker-item-left">
          ${logo}
          <div style="min-width:0;">
            <div class="picker-item-name">${esc(t.name)}</div>
            <div class="picker-item-sub">${esc(t.leagueName)}${t.isCurated ? ' · Full Cap &amp; Beat' : ''}</div>
          </div>
        </div>
        <span class="picker-check">✓</span>
      </button>
    `;
  }).join('') || `<div class="empty" style="grid-column:1/-1;">No teams match "${esc(APP.ui.pickerQuery)}".</div>`;

  const shareUrl = `${location.origin}/?teams=${encodeURIComponent(draft.join(','))}`;

  body.innerHTML = `
    <div>
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">
        <div class="dim" style="font-size:0.72rem;text-transform:uppercase;letter-spacing:0.06em;">Your Teams (${draft.length} / 12 max)</div>
        <button class="quiet-btn" onclick="resetMyTeams()">Reset Defaults</button>
      </div>
      <div class="picker-chips">${chipsHtml}</div>

      <div class="picker-controls">
        <input class="picker-search" id="pickerSearchInput" type="search" placeholder="Search Real Madrid, Lakers, Chiefs, Arsenal, RCB, Barcelona…" value="${esc(APP.ui.pickerQuery)}" oninput="setPickerQuery(this.value)" />
        <div class="picker-leagues">${leaguePills}</div>
      </div>

      <div class="picker-grid">${gridHtml}</div>

      <div class="picker-foot">
        <button class="quiet-btn" id="copyLineupBtn" onclick="copyWidgetText('${esc(shareUrl)}','copyLineupBtn')" ${draft.length ? '' : 'disabled'}>Copy Shareable Link</button>
        <div style="display:flex;gap:8px;">
          <button class="quiet-btn" data-close="teamsModal" onclick="document.getElementById('teamsModal').classList.add('hidden')">Cancel</button>
          <button class="seg-btn active" onclick="applyMyTeams()" ${draft.length ? '' : 'disabled'}>Save ${draft.length} Team${draft.length === 1 ? '' : 's'}</button>
        </div>
      </div>
    </div>
  `;
}

async function openTeamsModal() {
  APP.ui.pickerDraft = [...APP.myTeams];
  APP.ui.pickerQuery = '';
  document.getElementById('teamsModal').classList.remove('hidden');
  renderTeamsModal();
  await ensureCatalog();
  renderTeamsModal();
}

window.togglePickTeam = (key) => {
  const draft = APP.ui.pickerDraft || [...APP.myTeams];
  const idx = draft.indexOf(key);
  if (idx >= 0) draft.splice(idx, 1);
  else if (draft.length < 12) draft.push(key);
  APP.ui.pickerDraft = draft;
  renderTeamsModal();
};
window.setPickerLeague = (lg) => { APP.ui.pickerLeague = lg; renderTeamsModal(); };
window.setPickerQuery = (q) => {
  APP.ui.pickerQuery = q;
  const active = document.activeElement?.id === 'pickerSearchInput';
  const pos = document.activeElement?.selectionStart || q.length;
  renderTeamsModal();
  if (active) {
    const inp = document.getElementById('pickerSearchInput');
    if (inp) { inp.focus(); inp.setSelectionRange(pos, pos); }
  }
};
window.resetMyTeams = () => {
  APP.ui.pickerDraft = [...DEFAULT_TEAMS];
  renderTeamsModal();
};
window.applyMyTeams = () => {
  const next = (APP.ui.pickerDraft || []).slice(0, 12);
  if (!next.length) return;
  APP.myTeams = next;
  try { localStorage.setItem(MY_TEAMS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  document.getElementById('teamsModal').classList.add('hidden');
  if (APP.team !== 'hub' && !APP.myTeams.includes(APP.team)) {
    APP.team = 'hub';
    APP.tab = 'overview';
  }
  APP.ui.hubNewsFilter = 'all';
  // Keep URL clean or synced if user arrived via ?teams=
  if (new URLSearchParams(location.search).has('teams')) {
    const u = new URL(location.href);
    if (isCustomLineup()) u.searchParams.set('teams', APP.myTeams.join(','));
    else u.searchParams.delete('teams');
    history.replaceState({}, '', u.toString());
  }
  renderCurrent();
  fetchForCurrent(false);
  trackEvent('teams_save', { teams: APP.myTeams });
};

// ---------- 2x2 ANDROID WIDGET STUDIO ----------
const WIDGET_CFG = { mode: 'cards', liveOnly: false, transparent: false };

function buildWidgetUrl() {
  const q = new URLSearchParams();
  if (isCustomLineup()) q.set('teams', APP.myTeams.join(','));
  if (WIDGET_CFG.mode === 'list') q.set('mode', 'list');
  if (WIDGET_CFG.liveOnly) q.set('liveOnly', '1');
  if (WIDGET_CFG.transparent) q.set('bg', 'transparent');
  const qs = q.toString();
  return `${location.origin}/widget${qs ? `?${qs}` : ''}`;
}

function copyWidgetText(text, btnId) {
  navigator.clipboard?.writeText(text).catch(() => {});
  const btn = document.getElementById(btnId);
  if (btn) {
    const prev = btn.textContent;
    btn.textContent = 'Copied ✓';
    setTimeout(() => { btn.textContent = prev; }, 1600);
  }
}

function renderWidgetStudio() {
  const body = document.getElementById('widgetModalBody');
  if (!body) return;
  const wUrl = buildWidgetUrl();
  const apiUrl = isCustomLineup()
    ? `${location.origin}/api/widget?teams=${encodeURIComponent(APP.myTeams.join(','))}`
    : `${location.origin}/api/widget`;
  body.innerHTML = `
    <div class="widget-studio">
      <div class="widget-preview-stage">
        <div class="dim" style="font-size:0.7rem;text-transform:uppercase;letter-spacing:0.06em;">Live 2×2 Preview · Scroll Me</div>
        <div class="widget-frame-2x2">
          <iframe src="${esc(wUrl)}" title="2x2 Live Scores Widget Preview"></iframe>
        </div>
        <a class="quiet-btn" href="${esc(wUrl)}" target="_blank" rel="noopener">Open /widget ↗</a>
      </div>

      <div class="stack-sm">
        <div>
          <div class="dim" style="font-size:0.7rem;text-transform:uppercase;letter-spacing:0.06em;margin-bottom:6px;">Layout &amp; Options</div>
          <div class="seg-bar">
            <button class="seg-btn ${WIDGET_CFG.mode === 'cards' ? 'active' : ''}" onclick="setWidgetOpt('mode','cards')">Swipe Cards</button>
            <button class="seg-btn ${WIDGET_CFG.mode === 'list' ? 'active' : ''}" onclick="setWidgetOpt('mode','list')">Compact List</button>
            <button class="seg-btn ${!WIDGET_CFG.liveOnly ? 'active' : ''}" onclick="setWidgetOpt('liveOnly',false)">All ${APP.myTeams.length} Teams</button>
            <button class="seg-btn ${WIDGET_CFG.liveOnly ? 'active' : ''}" onclick="setWidgetOpt('liveOnly',true)">Live Only</button>
            <button class="seg-btn ${WIDGET_CFG.transparent ? 'active' : ''}" onclick="setWidgetOpt('transparent',!WIDGET_CFG.transparent)">Transparent</button>
          </div>
        </div>

        <div style="margin-top:4px;">
          <div class="dim" style="font-size:0.7rem;text-transform:uppercase;letter-spacing:0.06em;">Widget URL (Paste into Android Web Widget)</div>
          <div class="copy-row">
            <input class="copy-input" type="text" readonly value="${esc(wUrl)}" onclick="this.select()" />
            <button class="seg-btn active" id="copyWidgetUrlBtn" onclick="copyWidgetText('${esc(wUrl)}','copyWidgetUrlBtn')">Copy</button>
          </div>
        </div>

        <div style="margin-top:4px;">
          <div class="dim" style="font-size:0.7rem;text-transform:uppercase;letter-spacing:0.06em;">How to Pin on Android Home Screen</div>
          <ol class="step-list">
            <li>Install a free web-widget app from Google Play (e.g. <strong>Web Widget</strong>, <strong>HTML/Web Widget</strong>, or <strong>Meta Widget</strong>).</li>
            <li>Long-press your home screen → <strong>Widgets</strong> → place a <strong>2×2</strong> widget.</li>
            <li>Paste the <strong>Widget URL</strong> above and enable scrolling/touch. Live games auto-pin to the top and refresh every 25s.</li>
          </ol>
        </div>

        <div style="margin-top:4px;padding-top:10px;border-top:1px solid var(--border);">
          <div class="dim" style="font-size:0.7rem;text-transform:uppercase;letter-spacing:0.06em;">KWGT / Tasker JSON Endpoint</div>
          <div class="copy-row">
            <input class="copy-input" type="text" readonly value="${esc(apiUrl)}" onclick="this.select()" />
            <button class="quiet-btn" id="copyWidgetApiBtn" onclick="copyWidgetText('${esc(apiUrl)}','copyWidgetApiBtn')">Copy JSON</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

function openWidgetStudio() {
  document.getElementById('widgetModal').classList.remove('hidden');
  renderWidgetStudio();
}

window.setWidgetOpt = (k, v) => { WIDGET_CFG[k] = v; renderWidgetStudio(); };
window.copyWidgetText = copyWidgetText;

// ---------- PWA SERVICE WORKER & INSTALL PROMPT ----------
let deferredInstallPrompt = null;
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  document.getElementById('installAppBtn')?.classList.remove('hidden');
});

// ---------- FOLDABLE DEVICE POSTURE & VIEWPORT SEGMENTS OBSERVER ----------
function initFoldablePosture() {
  const root = document.documentElement;
  const mqH = window.matchMedia?.('(horizontal-viewport-segments: 2)');
  const mqV = window.matchMedia?.('(vertical-viewport-segments: 2)');
  const syncPosture = () => {
    const posture = navigator.devicePosture?.type || 'continuous';
    root.setAttribute('data-posture', posture);
    const seg = mqH?.matches ? 'dual-h' : (mqV?.matches ? 'dual-v' : 'single');
    root.setAttribute('data-segments', seg);
  };
  syncPosture();
  navigator.devicePosture?.addEventListener?.('change', syncPosture);
  mqH?.addEventListener?.('change', syncPosture);
  mqV?.addEventListener?.('change', syncPosture);
  window.addEventListener('orientationchange', syncPosture, { passive: true });
}

// Bootstrap
document.addEventListener('DOMContentLoaded', async () => {
  initFoldablePosture();
  hydrateCatalogCache();
  hydrateClientCache();

  // If user has custom non-curated teams, warm catalog metadata in parallel without blocking initial hub paint/fetch
  if (APP.myTeams.some((k) => !CURATED_SET.has(k)) && !APP.catalog) {
    ensureCatalog().then(() => { syncHeader(); renderCurrent(); });
  }

  // Support deep links from the 2x2 home screen widget or shared links (e.g., /?team=esp1-86)
  const urlTeam = new URLSearchParams(location.search).get('team');
  if (urlTeam) {
    if (!CURATED_SET.has(urlTeam) && !APP.catalog) await ensureCatalog();
    if (TEAM_META[urlTeam] || APP.catalogByKey[urlTeam]) {
      APP.team = urlTeam;
      APP.tab = 'overview';
    }
  }

  document.getElementById('brandHome').addEventListener('click', () => goTeam('hub'));
  document.getElementById('watchRegionBtn')?.addEventListener('click', openWatchModal);
  document.getElementById('myTeamsBtn')?.addEventListener('click', openTeamsModal);
  document.getElementById('widgetModalBtn')?.addEventListener('click', openWidgetStudio);
  document.getElementById('installAppBtn')?.addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice.catch(() => {});
    deferredInstallPrompt = null;
    document.getElementById('installAppBtn')?.classList.add('hidden');
  });

  const teamSwitchEl = document.getElementById('teamSwitch');
  teamSwitchEl.addEventListener('click', (e) => {
    const b = e.target.closest('.ts-btn');
    if (b) goTeam(b.dataset.team);
  });
  // Instant hover & touchstart prefetch on team tabs
  const onTeamIntent = (e) => {
    const b = e.target.closest('.ts-btn');
    if (b && b.dataset.team && b.dataset.team !== APP.team) prefetchRoute(b.dataset.team, 'overview');
  };
  teamSwitchEl.addEventListener('pointerenter', onTeamIntent, true);
  teamSwitchEl.addEventListener('touchstart', onTeamIntent, { passive: true });

  const subnavEl = document.getElementById('subnav');
  subnavEl.addEventListener('click', (e) => {
    const b = e.target.closest('.sub-tab');
    if (b) goTab(b.dataset.tab);
  });
  // Instant hover & touchstart prefetch on section tabs
  const onTabIntent = (e) => {
    const b = e.target.closest('.sub-tab');
    if (b && b.dataset.tab && b.dataset.tab !== APP.tab) prefetchRoute(APP.team, b.dataset.tab);
  };
  subnavEl.addEventListener('pointerenter', onTabIntent, true);
  subnavEl.addEventListener('touchstart', onTabIntent, { passive: true });

  document.getElementById('accentToggle').addEventListener('click', () => {
    if (APP.team === 'pistons') {
      APP.pistonsAccent = APP.pistonsAccent === 'pistons-teal' ? 'pistons-classic' : 'pistons-teal';
      localStorage.setItem('pc_accent', APP.pistonsAccent);
    } else if (APP.team === 'lions') {
      APP.lionsAccent = APP.lionsAccent === 'lions-honolulu' ? 'lions-black' : 'lions-honolulu';
      localStorage.setItem('lc_accent', APP.lionsAccent);
    }
    syncHeader();
  });
  document.getElementById('refreshBtn').addEventListener('click', async () => {
    const btn = document.getElementById('refreshBtn');
    btn.classList.add('spinning');
    await fetchForCurrent(true);
    btn.classList.remove('spinning');
  });
  document.querySelectorAll('[data-close]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.close;
      if (id === 'videoModal') closeVideoModal();
      else document.getElementById(id).classList.add('hidden');
    });
  });
  document.querySelectorAll('.modal-backdrop').forEach((bg) => {
    bg.addEventListener('click', (e) => {
      if (e.target === bg) {
        if (bg.id === 'videoModal') closeVideoModal();
        else bg.classList.add('hidden');
      }
    });
  });
  document.addEventListener('keydown', (e) => {
    const vidOpen = !document.getElementById('videoModal').classList.contains('hidden');
    if (e.key === 'Escape') {
      document.getElementById('boxModal').classList.add('hidden');
      closeVideoModal();
      document.getElementById('widgetModal').classList.add('hidden');
      document.getElementById('watchModal')?.classList.add('hidden');
      document.getElementById('teamsModal').classList.add('hidden');
    } else if (vidOpen && (e.key === 'ArrowDown' || e.key === 'ArrowRight')) {
      e.preventDefault();
      nextVideo();
    } else if (vidOpen && (e.key === 'ArrowUp' || e.key === 'ArrowLeft')) {
      e.preventDefault();
      prevVideo();
    }
  });

  renderCurrent();
  fetchForCurrent(false);
  trackEvent('session', { teams: APP.myTeams, team: APP.team, tab: APP.tab });
  trackEvent('view', { team: APP.team, tab: APP.tab });
  // Warm catalog in background after first paint so "+ My Teams" opens instantaneously
  setTimeout(() => ensureCatalog(), 1500);
  setInterval(updateSyncText, 15000);
  setInterval(() => {
    if (document.visibilityState === 'visible' && (APP.team === 'hub' || APP.tab === 'overview' || APP.tab === 'games' || APP.tab === 'markets')) {
      fetchForCurrent(false);
    }
  }, 60000);
});
