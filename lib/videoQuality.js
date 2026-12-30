const { XMLParser } = require('fast-xml-parser');

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  trimValues: true
});

const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

// Tier 3 (100): Official league, club, federation & primary broadcast channels
const TIER_OFFICIAL = [
  // Football / Soccer
  'manchester united', 'premier league', 'nbc sports', 'sky sports premier league',
  'sky sports football', 'sky sports news', 'tnt sports', 'bt sport', 'cbs sports golazo',
  'espn fc', 'espn uk', 'bbc sport', 'match of the day', 'itv sport', 'emirates fa cup',
  'the fa', 'uefa', 'champions league', 'dazn football', 'laliga', 'la liga', 'serie a',
  'bundesliga', 'ligue 1', 'mls', 'major league soccer', 'arsenal', 'liverpool fc',
  'chelsea football club', 'man city', 'manchester city', 'tottenham hotspur',
  'real madrid', 'fc barcelona', 'bayern munich', 'fc bayern', 'inter', 'ac milan',
  'juventus', 'psg', 'paris saint-germain', 'optus sport', 'beinsports', 'bein sports',
  'star sports', 'jiohotstar', 'hotstar', 'sony liv', 'sonyliv', 'sony sports network',
  // NBA
  'nba', 'detroit pistons', 'golden state warriors', 'espn', 'nba on espn', 'nba on tnt',
  'nba on prime', 'house of highlights', 'bleacher report', 'chaz nba', 'freedawkins',
  'motion station', 'mlg highlights', 'hooper highlights', 'nba g league',
  // NFL
  'nfl', 'detroit lions', 'san francisco 49ers', 'fox sports', 'cbs sports',
  'prime video sport', 'nfl throwback', 'nfl on espn', 'nfl on fox', 'nfl on cbs',
  'nbc sports bay area',
  // Cricket
  'icc', 'bcci', 'indian premier league', 'ipl', 'sunrisers hyderabad', 'cricbuzz',
  'espncricinfo', 'cricket.com.au', 'cricket australia', 'england & wales cricket board',
  'ecb', 'sky sports cricket', 'fox cricket', 'willow cricket', 'willow tv',
  'new zealand cricket', 'nzc', 'sri lanka cricket', 'pakistan cricket', 'windies cricket',
  'cricket south africa', 'bangladesh cricket', 'star sports india', 'jiocinema'
];

// Tier 2 (72): Reputable beat reporters, podcasts & high-signal tactical analysis channels
const TIER_TRUSTED = [
  // Man Utd & Soccer
  'the united stand', 'stretford paddock', 'talk of the devils', 'the athletic',
  'the athletic fc', 'tifo football', 'statman dave', 'mark goldbridge', 'the overlap',
  'stick to football', 'men in blazers', 'fourfourtwo', 'copa90', 'hitc sevens',
  'united peoples tv', 'stephen howson', 'carl anka', 'laurie whitwell', 'james ducker',
  'fabrizio romano', 'bbc radio 5 live', 'talksport', 'football daily',
  // NBA / NFL
  'pistons digest', 'locked on pistons', 'locked on warriors', 'locked on lions',
  'locked on 49ers', 'woodward sports', 'pride of detroit', '95.7 the game', 'knbr',
  'warriors digest', 'dub nation', 'thinking basketball', 'kenny for real',
  'the ringer', 'jj redick', 'pat mcafee', 'first take', 'get up', 'undisputed',
  'rich eisen', 'dan patrick', 'colin cowherd', 'shannon sharpe', 'pff', 'qb school',
  'brett kollmann', 'kyle posey', 'david lombardi', 'lombardi', 'detroit sports',
  // Cricket
  'crictracker', 'sports tak', 'ashwin', 'r ashwin', 'aakash chopra', 'tanay',
  'jarrod kimber', 'cricket with ash', 'the grade cricketer', 'sportskeeda cricket',
  'vikrant gupta', 'hindustan times', 'ndtv sports', 'wisden'
];

// Hard-blocked video game simulations, clickbait VFX farms & non-highlight spam
const GAMING_OR_SPAM_TITLE_RE = /\b(fl2[4-9]|football life|ea\s*fc\s*2[4-9]|fc\s*2[4-9]|eafc|efootball|pes\s*20\d\d|pes2[0-9]|fifa\s*2[3-9]|nba\s*2k\d\d|2k2[4-9]|madden\s*2[4-9]|cricket\s*2[4-9]|real cricket|wcc\s*[23]|dream cricket|gameplay|career mode|simulation|pc patch|ps5|xbox|mod showcase|watch\s*along|watchalong|live\s*stream(?:ing)?|dream11|my11circle|fantasy\s*(?:team|tips|prediction)|score\s*prediction|betting\s*tips|whatsapp\s*status|#shorts|full\s*match\s*replay\s*live)\b/i;

const SPAM_CHANNEL_RE = /\b(vfx|edits?|gaming|gamer|gameplay|highlights?\s*(?:hd|4k|tv|hub|zone|world|360|\d+)|ipl\.?highlight|cricket\s*360|football\s*360|soccer\s*360|goal\s*kick\s*fc|hd\s*tv|tv\s*live|free\s*live|status|shorts?|clips?\s*hd|footy\s*hd|sport\s*hd|trend(?:s|ing)?\s*tv)\b/i;

// Non-Latin scripts (Arabic, Cyrillic, CJK, Thai, Devanagari, etc.) in channel names — catches clickbait re-upload farms
const NON_LATIN_SCRIPT_RE = /[\u0600-\u06FF\u0750-\u077F\u0400-\u04FF\u0E00-\u0E7F\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/;

// Common team/club tokens to extract canonical matchup keys like "manutd_sunderland"
const TEAM_STOPWORDS = new Set([
  'the', 'fc', 'afc', 'cf', 'sc', 'united', 'city', 'club', 'football', 'basketball',
  'cricket', 'highlights', 'extended', 'full', 'game', 'match', 'goals', 'all', 'hd',
  '4k', 'premier', 'league', 'nba', 'nfl', 'ipl', 't20', 't20i', 'odi', 'test', 'cup',
  'champions', 'europa', 'season', 'week', 'mw', '2025', '2026', '2027', '25', '26', '27',
  'live', 'today', 'yesterday', 'official', 'video', 'recap', 'review', 'reaction',
  'analysis', 'tactics', 'press', 'conference', 'post', 'pre', 'new', 'latest', 'watch',
  'score', 'win', 'wins', 'beat', 'beats', 'defeats', 'vs', 'v', 'at', 'in', 'of', 'and',
  'for', 'with', 'from', 'to', 'on', 'by', 'a', 'an', 'men', 'mens', 'women', 'series',
  'tour', '1st', '2nd', '3rd', '4th', '5th', 'round', 'final', 'semi', 'quarter'
]);

function normalizeChannel(ch) {
  return String(ch || '').toLowerCase().replace(/[^a-z0-9\s.&'-]/g, ' ').replace(/\s+/g, ' ').trim();
}

function getChannelTier(channel) {
  const raw = String(channel || '').trim();
  if (!raw) return 0;
  if (NON_LATIN_SCRIPT_RE.test(raw)) return -1;
  const norm = normalizeChannel(raw);
  if (!norm) return -1;

  for (const ok of TIER_OFFICIAL) {
    if (norm === ok || norm.startsWith(`${ok} `) || norm.includes(ok)) {
      // Guard against "NBA 2K ..." or "Manchester United Fan VFX" masquerading as official
      if (SPAM_CHANNEL_RE.test(norm) || /\b2k\d|\bfc\s*2\d|\bpes\b|\bfifa\b|\bfl2\d/i.test(norm)) return -1;
      return 3;
    }
  }
  for (const tr of TIER_TRUSTED) {
    if (norm === tr || norm.includes(tr)) {
      if (SPAM_CHANNEL_RE.test(norm)) return -1;
      return 2;
    }
  }
  if (SPAM_CHANNEL_RE.test(norm)) return -1;
  return 1;
}

function parseViewsCount(viewsStr) {
  const s = String(viewsStr || '').toLowerCase().replace(/,/g, '').trim();
  const m = s.match(/([\d.]+)\s*([kmb])?/);
  if (!m) return 0;
  const n = Number(m[1]);
  if (!Number.isFinite(n)) return 0;
  if (m[2] === 'b') return n * 1e9;
  if (m[2] === 'm') return n * 1e6;
  if (m[2] === 'k') return n * 1e3;
  return n;
}

function parseDurationSeconds(dur) {
  const s = String(dur || '').trim();
  if (!s || !s.includes(':')) return -1;
  const p = s.split(':').map(Number);
  if (p.some((x) => !Number.isFinite(x))) return -1;
  if (p.length === 3) return p[0] * 3600 + p[1] * 60 + p[2];
  if (p.length === 2) return p[0] * 60 + p[1];
  return -1;
}

function isSpamOrLowQuality(video, tier) {
  const title = String(video?.title || '').trim();
  const channel = String(video?.channel || '').trim();
  if (!title || !video?.videoId) return true;
  if (tier < 0) return true;
  if (NON_LATIN_SCRIPT_RE.test(channel)) return true;
  if (GAMING_OR_SPAM_TITLE_RE.test(title)) return true;

  // Reject Shorts / ultra-short clips (< 45s) unless from official channel
  const durSec = parseDurationSeconds(video.duration);
  if (durSec > 0 && durSec < 45 && tier < 3) return true;

  // Unverified (Tier 1) channels get much stricter scrutiny to kill clickbait highlight farms
  if (tier <= 1) {
    const lower = title.toLowerCase();
    // Repeated "Highlights | Extended Highlights" or messy spam keyword stuffing ("mu man ut", "ind vs ... | ind vs ...")
    const pipeParts = title.split('|').map((x) => x.trim().toLowerCase()).filter(Boolean);
    if (pipeParts.length >= 3) {
      const uniqueParts = new Set(pipeParts.map((p) => p.replace(/[^a-z0-9]/g, '').slice(0, 18)));
      if (uniqueParts.size < pipeParts.length) return true;
    }
    if ((lower.match(/highlights/g) || []).length >= 2) return true;
    if (/\bmu\s+man\s+ut|\bman\s+ut\b|\bepl\s+hd\b|\bfull\s+hd\b/i.test(lower)) return true;
    // If an unknown channel posts a "vs ... highlights" clip, require at least 15K views (filters fresh spam bots)
    const looksLikeMatchHl = /\b(vs\.?|v\.?|@)\b/i.test(lower) && /\b(highlights?|goals?|extended)\b/i.test(lower);
    const views = parseViewsCount(video.views);
    if (looksLikeMatchHl && views > 0 && views < 15000) return true;
    if (looksLikeMatchHl && views === 0 && !video.fromRss) return true;
    // Unknown channel with tiny views (< 1.5K) is usually noise
    if (views > 0 && views < 1500) return true;
  }

  return false;
}

function normalizeTeamToken(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/\bmanchester\s+united\b|\bman\s+utd\b|\bman\s+united\b|\bmufc\b/g, 'manutd')
    .replace(/\bmanchester\s+city\b|\bman\s+city\b/g, 'mancity')
    .replace(/\bdetroit\s+pistons\b/g, 'pistons')
    .replace(/\bgolden\s+state\s+warriors\b|\bgsw\b/g, 'warriors')
    .replace(/\bdetroit\s+lions\b/g, 'lions')
    .replace(/\bsan\s+francisco\s+49ers\b|\b49ers\b|\bniners\b/g, 'niners')
    .replace(/\bsunrisers\s+hyderabad\b|\bsrh\b/g, 'srh')
    .replace(/\bsri\s+lanka\b|\bsl\b/g, 'srilanka')
    .replace(/\bnew\s+zealand\b|\bnz\b/g, 'newzealand')
    .replace(/\bsouth\s+africa\b|\bsa\b/g, 'southafrica')
    .replace(/\bwest\s+indies\b|\bwi\b/g, 'westindies')
    .replace(/\bindia\b|\bind\b/g, 'india')
    .replace(/\baustralia\b|\baus\b/g, 'australia')
    .replace(/\bengland\b|\beng\b/g, 'england')
    .replace(/\bzimbabwe\b|\bzim\b/g, 'zimbabwe')
    .replace(/\bpakistan\b|\bpak\b/g, 'pakistan')
    .replace(/\bbangladesh\b|\bban\b/g, 'bangladesh')
    .replace(/\btottenham\s+hotspur\b|\bspurs\b/g, 'tottenham')
    .replace(/\bnottingham\s+forest\b/g, 'nottforest')
    .replace(/\bwest\s+ham\b/g, 'westham')
    .replace(/\baston\s+villa\b/g, 'astonvilla')
    .replace(/\bcrystal\s+palace\b/g, 'crystalpalace')
    .replace(/\bnewcastle\s+united\b/g, 'newcastle')
    .replace(/\breal\s+madrid\b/g, 'realmadrid')
    .replace(/\bfc\s+barcelona\b|\bbarca\b/g, 'barcelona');
}

function extractMatchupKey(title) {
  const normRaw = normalizeTeamToken(title);
  const pickWord = (phrase) => {
    const words = String(phrase || '').replace(/[^a-z0-9\s]/g, ' ').trim().split(/\s+/).filter((w) => w.length >= 3 && !TEAM_STOPWORDS.has(w));
    return words[words.length - 1] || words[0] || '';
  };

  // Catch scoreline formats like "Man United 2-0 Sunderland" or "IND 180-5 SL"
  const scoreM = normRaw.match(/\b([a-z0-9]+(?:\s+[a-z0-9]+)?)\s+\d{1,3}\s*[-–:]\s*\d{1,3}\s+([a-z0-9]+(?:\s+[a-z0-9]+)?)\b/);
  if (scoreM) {
    const a = pickWord(scoreM[1]);
    const b = pickWord(scoreM[2]);
    if (a && b && a !== b) return [a, b].sort().join('_vs_');
  }

  const norm = normRaw
    .replace(/\b\d+\s*[-–:]\s*\d+\b/g, ' ')
    .replace(/[^a-z0-9\s@]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const m = norm.match(/\b([a-z0-9]+(?:\s+[a-z0-9]+)?)\s+(?:vs|v|at|@)\s+([a-z0-9]+(?:\s+[a-z0-9]+)?)\b/);
  if (!m) return '';
  const a = pickWord(m[1]);
  const b = pickWord(m[2]);
  if (!a || !b || a === b) return '';
  return [a, b].sort().join('_vs_');
}

function titleTokenSet(title) {
  return new Set(
    normalizeTeamToken(title)
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !TEAM_STOPWORDS.has(w))
  );
}

function jaccardSim(setA, setB) {
  if (!setA.size || !setB.size) return 0;
  let inter = 0;
  for (const w of setA) if (setB.has(w)) inter++;
  const union = setA.size + setB.size - inter;
  return union ? inter / union : 0;
}

function videoTimestampMs(v) {
  const ts = new Date(v?.publishedAt || 0).getTime();
  return Number.isFinite(ts) ? ts : 0;
}

// Geo-locked broadcast channels so US/India viewers don't hit "not available in your country" errors
const REGION_US_CHANNELS = [
  'nbc sports', 'cbs sports golazo', 'bein sports usa', 'usa network', 'peacock',
  'fox soccer', 'nbc sports bay area'
];
const REGION_UK_CHANNELS = [
  'sky sports premier league', 'sky sports football', 'sky sports news',
  'tnt sports', 'bt sport', 'bbc sport', 'match of the day', 'itv sport'
];
const REGION_IN_CHANNELS = [
  'jiohotstar', 'hotstar', 'sony liv', 'sonyliv', 'sony sports network',
  'star sports', 'star sports india', 'jiocinema', 'fancode'
];

function getChannelPlayableRegions(channel, category = 'match', title = '') {
  const norm = normalizeChannel(channel);
  if (!norm) return ['ALL'];
  if (REGION_UK_CHANNELS.some((k) => norm === k || norm.includes(k))) return ['UK'];
  if (REGION_US_CHANNELS.some((k) => norm === k || norm.includes(k))) return ['US'];
  if (REGION_IN_CHANNELS.some((k) => norm === k || norm.includes(k))) return ['IN'];
  // ESPN FC full La Liga / Bundesliga match highlights are US-locked; talk/analysis is global
  if ((norm === 'espn fc' || norm === 'espn') && category === 'match' && /\b(la\s*liga|laliga|bundesliga|copa del rey|fa cup|highlights)\b/i.test(title)) {
    return ['US'];
  }
  return ['ALL'];
}

// Channels that produce talk, analysis, podcasts & fan reactions (never own full match highlight rights)
const TALK_ONLY_CHANNELS = [
  'the united stand', 'stretford paddock', 'talk of the devils', 'the athletic',
  'the athletic fc', 'tifo football', 'statman dave', 'mark goldbridge', 'the overlap',
  'stick to football', 'men in blazers', 'fourfourtwo', 'copa90', 'hitc sevens',
  'united peoples tv', 'stephen howson', 'carl anka', 'laurie whitwell', 'james ducker',
  'fabrizio romano', 'bbc radio 5 live', 'talksport', 'football daily',
  'pistons digest', 'locked on pistons', 'locked on warriors', 'locked on lions',
  'locked on 49ers', 'woodward sports', 'pride of detroit', '95.7 the game', 'knbr',
  'warriors digest', 'dub nation', 'thinking basketball', 'kenny for real',
  'the ringer', 'jj redick', 'pat mcafee', 'first take', 'get up', 'undisputed',
  'rich eisen', 'dan patrick', 'colin cowherd', 'shannon sharpe', 'pff', 'qb school',
  'brett kollmann', 'kyle posey', 'david lombardi', 'cricbuzz', 'espncricinfo',
  'crictracker', 'sports tak', 'ashwin', 'r ashwin', 'aakash chopra', 'tanay',
  'jarrod kimber', 'cricket with ash', 'the grade cricketer', 'sportskeeda cricket',
  'vikrant gupta', 'hindustan times', 'ndtv sports', 'wisden'
];

// Explicit non-match studio, talk, press conference, interview & locker-room social clips
const NON_MATCH_TITLE_RE = /(\?|\b(matchday\s+live|countdown\s+to\s+kickoff|reaction|fancam|fan\s+cam|press\s+conference|post[\s-]?match|post[\s-]?game|pre[\s-]?match|pre[\s-]?game|preview|review|tactics|tactical|analysis|breakdown|film\s+room|podcast|debate|discusses|reflects|interview|welcomes|introduce|introduces|player\s+of\s+the\s+match|man\s+of\s+the\s+match|national\s+anthem|anthem|behind\s+the\s+scenes|inside\s+training|training\s+ground|locker\s+room|dressing\s+room|tunnel\s+cam|mic'?d\s+up|blind\s+ranking|ranking|auction|draft|trade\s+rum|injury\s+update|back[\s-]to[\s-]back|end\s+the\s+year|best\s+of\s+20\d\d|curse|story\s+of|memorable\s+year|explains|reacts|says|speaks|head\s+coach|welcomes|sights\s+and\s+sounds)\b)/i;

// Strict match highlight footage patterns
const FULL_MATCH_HL_RE = /\b(full\s+game\s+highlights|extended\s+highlights|game\s+highlights|match\s+highlights|premier\s+league\s+highlights|nba\s+highlights|nfl\s+highlights|ipl\s+highlights|t20i?\s+highlights|odi\s+highlights|test\s+highlights|week\s+\d+\s+highlights|condensed\s+game|all\s+goals|game\s+recap|match\s+recap|mini[\s-]?match)\b/i;
const MATCHUP_SEP_RE = /\b(vs\.?|v\.?|@)\b|\b\d{1,3}\s*[-–]\s*\d{1,3}\b/i;
const PLAYER_STAT_OR_PLAY_RE = /\b(\d+\s*(pts|points|reb|rebs|ast|asts|yds|yards|tds?|touchdowns?|wickets?|runs?|goals?|sixes|fours)|hat[\s-]?trick|doubles\s+.*lead|scores|equalizer|equaliser|winner|buzzer[\s-]?beater|game[\s-]?winner|dunk|poster|interception|touchdown|century|fifty|5[\s-]?wicket|masterclass|every\s+touch|best\s+plays|top\s+plays|highlights\s+vs)\b/i;

function classifyVideoCategory(video) {
  const title = String(video?.title || '').trim();
  const channelNorm = normalizeChannel(video?.channel || '');
  const hasPlayers = Array.isArray(video?.players) && video.players.length > 0;

  // 1. Talk-only channels or non-match/social/studio titles NEVER belong in Match highlights
  const isTalkChannel = TALK_ONLY_CHANNELS.some((k) => channelNorm === k || channelNorm.includes(k));
  if (isTalkChannel || NON_MATCH_TITLE_RE.test(title)) {
    return 'analysis';
  }

  // 2. Full team-vs-team game highlights / recaps -> strictly Match
  if (FULL_MATCH_HL_RE.test(title)) {
    return 'match';
  }

  // 3. Individual player reels or single-player play clips -> Player
  if (hasPlayers && (PLAYER_STAT_OR_PLAY_RE.test(title) || /\bhighlights?\b/i.test(title))) {
    return 'player';
  }
  if (!MATCHUP_SEP_RE.test(title) && PLAYER_STAT_OR_PLAY_RE.test(title)) {
    return 'player';
  }

  // 4. Matchup + "highlights" (e.g. "Man Utd vs Sunderland Highlights", "Pistons vs Pelicans | Highlights") -> Match
  if (MATCHUP_SEP_RE.test(title) && /\b(highlights?|goals?|recap|summary)\b/i.test(title)) {
    return 'match';
  }

  // 5. Individual player named with no full-match highlight -> Player only if action/clip, otherwise Analysis/Talk & Clips
  if (hasPlayers && /\b(goal|assist|save|skill|dunk|td|touchdown|wicket|six|four|clutch|debut)\b/i.test(title)) {
    return 'player';
  }

  // 6. Everything else (club promos, locker-room clips, features, press clips) -> Analysis / Talk & Clips
  return 'analysis';
}

/**
 * Curate, score, anti-spam filter, and deduplicate a single team's video list.
 * Guarantees official/trusted channels win over spam re-uploads and collapses
 * duplicate highlights of the exact same match into the single best clip.
 */
function curateTeamVideos(rawVideos, opts = {}) {
  const maxItems = opts.maxItems || 28;
  const now = Date.now();

  // 1. Enrich with authority tier, strict category & drop spam/gaming
  const byId = new Map();
  for (const v of rawVideos || []) {
    if (!v?.videoId || byId.has(v.videoId)) continue;
    const tier = v.externalOnly ? 3 : (v.isOfficial ? 3 : getChannelTier(v.channel));
    if (!v.externalOnly && isSpamOrLowQuality(v, tier)) continue;
    const ms = videoTimestampMs(v);
    const views = parseViewsCount(v.views);
    const matchupKey = extractMatchupKey(v.title);
    const strictCategory = classifyVideoCategory(v);
    const playableRegions = Array.isArray(v.playableRegions) && v.playableRegions.length
      ? v.playableRegions
      : (v.externalOnly ? ['ALL'] : getChannelPlayableRegions(v.channel, strictCategory, v.title));
    byId.set(v.videoId, {
      ...v,
      category: strictCategory,
      qualityTier: tier,
      isOfficial: tier >= 3,
      playableRegions,
      _ms: ms,
      _views: views,
      _matchupKey: matchupKey,
      _tokens: titleTokenSet(v.title)
    });
  }

  let candidates = Array.from(byId.values());

  // If we have plenty of official + trusted videos (>= 8), drop all Tier 1 unknown match-highlight re-uploads
  const highQualityCount = candidates.filter((v) => v.qualityTier >= 2).length;
  if (highQualityCount >= 8) {
    candidates = candidates.filter((v) => v.qualityTier >= 2 || (v.category !== 'match' && v._views >= 25000));
  }

  // 2. Rank so deduplication always picks the BEST copy of each matchup first
  //    (Tier 3 official > Tier 2 trusted > Tier 1 community; within same tier, newer & higher views win)
  candidates.sort((a, b) => {
    const bucketA = Math.floor((now - a._ms) / (36 * 3600 * 1000));
    const bucketB = Math.floor((now - b._ms) / (36 * 3600 * 1000));
    // Within a 36h freshness window, channel quality beats raw upload minute
    if (Math.abs(bucketA - bucketB) <= 1 && a.qualityTier !== b.qualityTier) {
      return b.qualityTier - a.qualityTier;
    }
    if (a.qualityTier !== b.qualityTier && Math.abs(a._ms - b._ms) < 72 * 3600 * 1000) {
      return b.qualityTier - a.qualityTier;
    }
    const diff = b._ms - a._ms;
    if (Math.abs(diff) < 12 * 3600 * 1000 && a._views !== b._views) return b._views - a._views;
    return diff;
  });

  // 3. Deduplicate by matchup+category+region (keep 1 best highlight per matchup per playable region so US & global copies survive!)
  const kept = [];
  const matchupSlots = new Map(); // key -> timestamp of kept video
  const channelCounts = new Map();

  for (const v of candidates) {
    const chKey = normalizeChannel(v.channel) || 'unknown';
    const maxPerChannel = v.qualityTier >= 3 ? 6 : (v.qualityTier === 2 ? 3 : 1);
    if ((channelCounts.get(chKey) || 0) >= maxPerChannel) continue;

    const regTag = (v.playableRegions || ['ALL']).join(',');
    // Matchup dedupe: never show 2 highlights of the same game for the same region bucket within 72h
    if (v._matchupKey) {
      const slotKey = `${v._matchupKey}:${v.category === 'analysis' ? 'analysis' : 'hl'}:${regTag}`;
      const prevMs = matchupSlots.get(slotKey);
      if (prevMs && Math.abs(prevMs - v._ms) < 72 * 3600 * 1000) continue;
    }

    // Near-duplicate title dedupe within same region bucket
    const isNearDup = kept.some((k) => {
      if ((k.playableRegions || ['ALL']).join(',') !== regTag) return false;
      if (Math.abs(k._ms - v._ms) > 48 * 3600 * 1000) return false;
      return jaccardSim(k._tokens, v._tokens) >= 0.62;
    });
    if (isNearDup) continue;

    kept.push(v);
    if (v._matchupKey) {
      const slotKey = `${v._matchupKey}:${v.category === 'analysis' ? 'analysis' : 'hl'}:${regTag}`;
      matchupSlots.set(slotKey, v._ms);
    }
    channelCounts.set(chKey, (channelCounts.get(chKey) || 0) + 1);
    if (kept.length >= maxItems) break;
  }

  // 4. Final chronological sort (newest-first, with official channels winning same-day ties)
  kept.sort((a, b) => {
    const diff = b._ms - a._ms;
    if (Math.abs(diff) < 8 * 3600 * 1000 && a.qualityTier !== b.qualityTier) {
      return b.qualityTier - a.qualityTier;
    }
    return diff;
  });

  return kept.map(({ _ms, _views, _matchupKey, _tokens, ...clean }) => clean);
}

/**
 * Curate combined multi-team Hub Videos feed so no single team or channel floods the top.
 */
function curateHubVideos(rawMerged, maxItems = 72) {
  const deduped = [];
  const seenIds = new Set();
  const seenTeamMatchups = new Map();

  // Enrich & sort with quality-aware recency and strict category
  const enriched = (rawMerged || []).map((v) => {
    const tier = v.externalOnly ? 3 : (typeof v.qualityTier === 'number' ? v.qualityTier : (v.isOfficial ? 3 : getChannelTier(v.channel)));
    const strictCategory = classifyVideoCategory(v);
    const playableRegions = Array.isArray(v.playableRegions) && v.playableRegions.length
      ? v.playableRegions
      : (v.externalOnly ? ['ALL'] : getChannelPlayableRegions(v.channel, strictCategory, v.title));
    return {
      ...v,
      category: strictCategory,
      qualityTier: tier,
      isOfficial: tier >= 3,
      playableRegions,
      _ms: videoTimestampMs(v),
      _matchupKey: extractMatchupKey(v.title)
    };
  }).filter((v) => v.videoId && (v.externalOnly || !isSpamOrLowQuality(v, v.qualityTier)));

  enriched.sort((a, b) => {
    const diff = b._ms - a._ms;
    if (Math.abs(diff) < 8 * 3600 * 1000 && a.qualityTier !== b.qualityTier) {
      return b.qualityTier - a.qualityTier;
    }
    return diff;
  });

  for (const v of enriched) {
    if (seenIds.has(v.videoId)) continue;
    const regTag = (v.playableRegions || ['ALL']).join(',');
    if (v._matchupKey) {
      const mk = `${v.teamKey || ''}:${v._matchupKey}:${v.category === 'analysis' ? 'analysis' : 'hl'}:${regTag}`;
      const prev = seenTeamMatchups.get(mk);
      if (prev && Math.abs(prev - v._ms) < 72 * 3600 * 1000) continue;
      seenTeamMatchups.set(mk, v._ms);
    }
    seenIds.add(v.videoId);
    deduped.push(v);
  }

  // Smooth bursty runs: never allow > 2 consecutive videos from the exact same team in the combined feed
  const balanced = [];
  const pool = [...deduped];
  while (pool.length && balanced.length < maxItems) {
    const last1 = balanced[balanced.length - 1]?.teamKey;
    const last2 = balanced[balanced.length - 2]?.teamKey;
    let pickIdx = 0;
    if (last1 && last1 === last2) {
      const alt = pool.findIndex((x) => x.teamKey !== last1);
      if (alt >= 0 && alt <= 8) pickIdx = alt;
    }
    balanced.push(pool.splice(pickIdx, 1)[0]);
  }

  return balanced.map(({ _ms, _matchupKey, ...clean }) => clean);
}

/**
 * Shared YouTube official channel Atom RSS fetcher (zero spam, exact ISO published dates).
 */
async function fetchOfficialChannelRss(channelId, channelLabel, opts = {}) {
  const { keywords = null, classifyFn = null, maxItems = 10 } = opts;
  try {
    const res = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`, {
      headers: { 'User-Agent': UA, Accept: 'application/xml,text/xml,*/*' },
      signal: AbortSignal.timeout(7000)
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const doc = xmlParser.parse(xml);
    const entries = Array.isArray(doc?.feed?.entry) ? doc.feed.entry : (doc?.feed?.entry ? [doc.feed.entry] : []);
    const out = [];
    for (const e of entries) {
      const title = String(e.title || '').trim();
      const videoId = e['yt:videoId'] || String(e.id || '').split(':').pop();
      if (!title || !videoId) continue;
      if (keywords && keywords.length) {
        const lower = title.toLowerCase();
        if (!keywords.some((k) => lower.includes(k))) continue;
      }
      const lower = title.toLowerCase();
      if (GAMING_OR_SPAM_TITLE_RE.test(title)) continue;
      const meta = classifyFn ? classifyFn(title, channelLabel) : {
        category: (lower.includes('tactics') || lower.includes('analysis') || lower.includes('press conference') || lower.includes('postgame') || lower.includes('podcast') || lower.includes('preview') || lower.includes('review')) ? 'analysis' : 'match',
        players: []
      };
      const viewsRaw = Number(e?.['media:group']?.['media:community']?.['media:statistics']?.['@_views'] || 0);
      const views = viewsRaw >= 1e6 ? `${(viewsRaw / 1e6).toFixed(1)}M views`
        : viewsRaw >= 1e3 ? `${Math.round(viewsRaw / 1e3)}K views`
        : (viewsRaw > 0 ? `${viewsRaw} views` : '');
      const resolvedChannel = channelLabel || e?.author?.name || 'YouTube';
      const tier = getChannelTier(resolvedChannel);
      const effectiveTier = tier >= 2 ? tier : 3;
      const cat = meta.category || 'match';
      out.push({
        videoId,
        title,
        channel: resolvedChannel,
        publishedAt: e.published || e.updated || new Date().toISOString(),
        publishedLabel: '',
        duration: '',
        views,
        thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        url: `https://www.youtube.com/watch?v=${videoId}`,
        category: cat,
        players: meta.players || [],
        isOfficial: effectiveTier >= 3,
        qualityTier: effectiveTier,
        playableRegions: getChannelPlayableRegions(resolvedChannel, cat, title),
        fromRss: true
      });
      if (out.length >= maxItems) break;
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * Official off-YouTube video portal extractor for BCCI.tv and IPLT20.com (Next.js RSC Staylive payload).
 * Returns official match highlights, interviews & clips playable globally on the official site.
 */
async function fetchStaylivePortalVideos(pageUrl, origin, sourceLabel, opts = {}) {
  const { keywords = null, excludeRe = null, classifyFn = null, maxItems = 12, sourceBadge = sourceLabel } = opts;
  try {
    const res = await fetch(pageUrl, {
      headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml,*/*' },
      signal: AbortSignal.timeout(8000)
    });
    if (!res.ok) return [];
    const html = await res.text();
    const chunks = [];
    const re = /self\.__next_f\.push\(\[1,"((?:\\.|[^"\\])*)"\]\)/g;
    let m;
    while ((m = re.exec(html))) {
      try { chunks.push(JSON.parse(`"${m[1]}"`)); } catch { /* ignore chunk */ }
    }
    const joined = chunks.join('');
    const vIdx = joined.indexOf('"videos":[');
    if (vIdx < 0) return [];
    let i = vIdx + 9;
    let depth = 0;
    let inStr = false;
    let escaped = false;
    for (; i < joined.length; i++) {
      const ch = joined[i];
      if (escaped) { escaped = false; continue; }
      if (ch === '\\') { escaped = true; continue; }
      if (ch === '"') { inStr = !inStr; continue; }
      if (!inStr) {
        if (ch === '[') depth++;
        else if (ch === ']') { depth--; if (depth === 0) break; }
      }
    }
    const rawList = JSON.parse(joined.slice(vIdx + 9, i + 1));
    if (!Array.isArray(rawList)) return [];
    const out = [];
    const seen = new Set();
    for (const item of rawList) {
      const slug = String(item?.slug || '').trim();
      const title = String(item?.title || '').replace(/\u00a0/g, ' ').trim();
      if (!slug || !title || seen.has(slug)) continue;
      if (excludeRe && excludeRe.test(title)) continue;
      if (keywords && keywords.length) {
        const hay = `${title} ${item?.taxonomy?.category?.name || ''}`.toLowerCase();
        if (!keywords.some((k) => hay.includes(k))) continue;
      }
      seen.add(slug);
      const catName = String(item?.taxonomy?.category?.name || '').toLowerCase();
      const meta = classifyFn ? classifyFn(title, sourceLabel) : {
        category: (catName.includes('press') || catName.includes('interview') || catName.includes('feature') || catName.includes('auction')) ? 'analysis' : 'match',
        players: []
      };
      const thumb = item?.thumbnails?.medium || item?.thumbnails?.small || item?.thumbnails?.large || '';
      out.push({
        videoId: `ext_${item.id || slug.slice(0, 24)}`,
        title,
        channel: sourceLabel,
        publishedAt: item.publishedDate || item.createdAt || new Date().toISOString(),
        publishedLabel: '',
        duration: item.duration || '',
        views: '',
        thumbnail: thumb,
        url: `${origin}/videos/${slug}`,
        category: meta.category || 'match',
        players: meta.players || [],
        isOfficial: true,
        qualityTier: 3,
        playableRegions: ['ALL'],
        externalOnly: true,
        sourceBadge,
        fromRss: true
      });
      if (out.length >= maxItems) break;
    }
    return out;
  } catch {
    return [];
  }
}

module.exports = {
  getChannelTier,
  getChannelPlayableRegions,
  isSpamOrLowQuality,
  extractMatchupKey,
  curateTeamVideos,
  curateHubVideos,
  fetchOfficialChannelRss,
  fetchStaylivePortalVideos
};
