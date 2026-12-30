// Live Aggregator for Detroit Lions News, YouTube Video Hub, Lions + National NFL Podcasts (w/ Timestamps), & r/detroitlions Socials/Memes/Trade Rumors

const { XMLParser } = require('fast-xml-parser');
const { curateTeamVideos, fetchOfficialChannelRss } = require('./videoQuality');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  trimValues: true,
  processEntities: { enabled: true, maxTotalExpansions: 50000, maxEntityCount: 50000 }
});

const LIONS_KEYWORDS = [
  'lions', 'detroit lions', 'jared goff', 'goff', 'jahmyr gibbs', 'gibbs',
  'amon-ra', 'st. brown', 'aidan hutchinson', 'hutchinson', 'jameson williams',
  'sam laporta', 'laporta', 'penei sewell', 'sewell', 'brian branch',
  'kerby joseph', 'jack campbell', 'alim mcneill', 'dan campbell', 'brad holmes',
  'drew petzing', 'kelvin sheppard', 'ford field', 'one pride'
];

const LIONS_HIGHLIGHT_PLAYERS = [
  'Jahmyr Gibbs', 'Jared Goff', 'Amon-Ra St. Brown', 'Aidan Hutchinson',
  'Jameson Williams', 'Sam LaPorta', 'Brian Branch', 'Kerby Joseph',
  'Jack Campbell', 'Penei Sewell'
];

const LIONS_PODCAST_SHOWS = [
  // Dedicated Lions podcasts
  { appleId: '1140514879', name: 'Locked On Lions', hosts: 'Matt Dery', type: 'team' },
  { appleId: '1040380210', name: 'Pride of Detroit', hosts: 'Jeremy Reisman & Pride of Detroit', type: 'team' },
  { appleId: '1594683060', name: 'Dungeon of Doom', hosts: 'Kyle Meinke & Ben Raven (MLive)', type: 'team' },
  { appleId: '1003655963', name: 'The Detroit Lions Podcast', hosts: 'Chris & Jeff Risdon', type: 'team' },
  // National NFL shows scanned for Lions mentions & timestamp chapters
  { appleId: '1528622068', name: 'The Athletic Football Show', hosts: 'Robert Mays & Derrik Klassen', type: 'national' },
  { appleId: '1761398472', name: 'Check the Mic', hosts: 'Steve Palazzolo & Sam Monson', type: 'national' },
  { appleId: '1043699613', name: 'The Bill Simmons Podcast', hosts: 'Bill Simmons', type: 'national' },
  { appleId: '1109282822', name: 'The Ringer NFL Show', hosts: 'Sheil Kapadia & Diante Lee', type: 'national' }
];

const LIONS_BEAT_REPORTERS = [
  { name: 'Dave Birkett', outlet: 'Detroit Free Press', role: 'Lions Beat Writer', x: 'https://x.com/davebirkett', bsky: 'https://bsky.app/search?q=dave+birkett+lions' },
  { name: 'Colton Pouncy', outlet: 'The Athletic', role: 'Lions Beat Writer', x: 'https://x.com/colton_pouncy', bsky: 'https://bsky.app/search?q=colton+pouncy+lions' },
  { name: 'Justin Rogers', outlet: 'Detroit Football Network', role: 'Lions Insider', x: 'https://x.com/Justin_Rogers', bsky: 'https://bsky.app/search?q=justin+rogers+lions' },
  { name: 'Kyle Meinke', outlet: 'MLive', role: 'Lions Beat Writer', x: 'https://x.com/kmeinke', bsky: 'https://bsky.app/search?q=kyle+meinke+lions' },
  { name: 'Jeremy Reisman', outlet: 'Pride of Detroit', role: 'Managing Editor', x: 'https://x.com/DetroitOnLion', bsky: 'https://bsky.app/search?q=pride+of+detroit+lions' },
  { name: 'Nolan Bianchi', outlet: 'The Detroit News', role: 'Lions Beat Writer', x: 'https://x.com/nolanbianchi', bsky: 'https://bsky.app/search?q=nolan+bianchi+lions' },
  { name: 'Eric Woodyard', outlet: 'ESPN', role: 'Lions Nation Reporter', x: 'https://x.com/E_Woodyard', bsky: 'https://bsky.app/search?q=eric+woodyard+lions' }
];

let lionsPodCache = null;
let lionsPodCachedAt = 0;

function stripHtml(html) {
  if (!html) return '';
  return String(html)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function asArray(val) { return !val ? [] : (Array.isArray(val) ? val : [val]); }
function textVal(node) {
  if (node === null || node === undefined) return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (typeof node === 'object') return String(node['#text'] || node['@_href'] || '');
  return '';
}
function parseDateSafe(d) {
  if (!d) return new Date(0).toISOString();
  const parsed = new Date(d);
  return Number.isNaN(parsed.getTime()) ? new Date(0).toISOString() : parsed.toISOString();
}

async function fetchText(url, timeoutMs = 8500) {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: 'application/rss+xml, application/xml, text/xml, text/html, */*' },
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.text();
}

async function fetchRssItems(url, sourceName, tier = 'beat') {
  try {
    const xml = await fetchText(url);
    const doc = xmlParser.parse(xml);
    const channel = doc?.rss?.channel;
    const feed = doc?.feed;
    if (channel) {
      return asArray(channel.item).map((item) => ({
        title: stripHtml(textVal(item.title)),
        link: textVal(item.link),
        pubDate: parseDateSafe(item.pubDate || item['dc:date']),
        description: stripHtml(textVal(item.description || item['content:encoded'])).slice(0, 320),
        source: stripHtml(textVal(item.source)) || sourceName,
        author: stripHtml(textVal(item['dc:creator'] || item.author || sourceName)),
        tier,
        image: typeof (item['media:content']?.['@_url'] || item['media:thumbnail']?.['@_url']) === 'string'
          ? (item['media:content']?.['@_url'] || item['media:thumbnail']?.['@_url']) : ''
      })).filter((x) => x.title && x.link);
    }
    if (feed) {
      return asArray(feed.entry).map((entry) => {
        const links = asArray(entry.link);
        const alt = links.find((l) => l['@_rel'] === 'alternate') || links[0];
        return {
          title: stripHtml(textVal(entry.title)),
          link: typeof alt === 'string' ? alt : (alt?.['@_href'] || ''),
          pubDate: parseDateSafe(entry.published || entry.updated),
          description: stripHtml(textVal(entry.summary || entry.content)).slice(0, 320),
          source: sourceName,
          author: stripHtml(textVal(entry.author?.name || sourceName)),
          tier,
          image: ''
        };
      }).filter((x) => x.title && x.link);
    }
  } catch (err) {
    console.warn(`[Lions RSS] ${sourceName} failed:`, err.message);
  }
  return [];
}

// 1. NEWS
async function fetchLionsNews() {
  const sources = [
    (async () => {
      try {
        const res = await fetch('https://site.api.espn.com/apis/site/v2/sports/football/nfl/news?team=8&limit=20', {
          headers: { 'User-Agent': UA },
          signal: AbortSignal.timeout(8000)
        });
        if (!res.ok) return [];
        const data = await res.json();
        return (data.articles || []).map((a) => ({
          title: a.headline || '',
          link: a.links?.web?.href || '',
          pubDate: parseDateSafe(a.published),
          description: a.description || '',
          source: 'ESPN',
          author: a.byline || 'ESPN NFL',
          tier: 'national',
          image: a.images?.[0]?.url || ''
        }));
      } catch {
        return [];
      }
    })(),
    fetchRssItems(
      'https://news.google.com/rss/search?q=%22Detroit+Lions%22+(site:freep.com+OR+site:detroitnews.com+OR+site:mlive.com+OR+site:nytimes.com/athletic+OR+site:detroitfootball.net)+when:14d&hl=en-US&gl=US&ceid=US:en',
      'Detroit Beat',
      'beat'
    ),
    fetchRssItems('https://www.prideofdetroit.com/rss/index.xml', 'Pride of Detroit', 'beat'),
    fetchRssItems('https://www.profootballrumors.com/detroit-lions/feed', 'Pro Football Rumors', 'rumor'),
    fetchRssItems('https://www.nytimes.com/athletic/rss/nfl/lions/', 'The Athletic', 'beat'),
    fetchRssItems(
      'https://news.google.com/rss/search?q=%22Detroit+Lions%22+NFL+when:7d&hl=en-US&gl=US&ceid=US:en',
      'NFL Wire',
      'national'
    )
  ];

  const all = (await Promise.all(sources)).flat();
  const seen = new Set();
  const deduped = [];

  for (const item of all) {
    const key = item.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 52);
    if (!key || seen.has(key)) continue;
    seen.add(key);

    let tier = item.tier;
    const srcLower = (item.source || '').toLowerCase();
    const tLower = item.title.toLowerCase();
    if (srcLower.includes('free press') || srcLower.includes('detroit news') || srcLower.includes('mlive') || srcLower.includes('athletic') || srcLower.includes('pride of detroit')) {
      tier = 'beat';
    } else if (srcLower.includes('rumor') || tLower.includes('trade') || tLower.includes('sign') || tLower.includes('rumor')) {
      tier = 'rumor';
    }

    let cleanTitle = item.title;
    const dashIdx = cleanTitle.lastIndexOf(' - ');
    if (dashIdx > 25 && cleanTitle.length - dashIdx < 45) cleanTitle = cleanTitle.slice(0, dashIdx).trim();

    deduped.push({ ...item, title: cleanTitle, tier });
  }

  deduped.sort((a, b) => new Date(b.pubDate) - new Date(a.pubDate));
  return {
    articles: deduped.slice(0, 40),
    reporters: LIONS_BEAT_REPORTERS,
    updatedAt: new Date().toISOString()
  };
}

// 2. VIDEO HUB
function classifyLionsVideo(title, channelName) {
  const t = `${title} ${channelName}`.toLowerCase();
  const matchedPlayers = LIONS_HIGHLIGHT_PLAYERS.filter((name) => {
    const parts = name.toLowerCase().split(' ');
    return t.includes(name.toLowerCase()) || (parts[parts.length - 1].length > 4 && t.includes(parts[parts.length - 1]));
  });
  let category = 'match';
  if (t.includes('podcast') || t.includes('film') || t.includes('breakdown') || t.includes('reaction') || t.includes('locked on') || t.includes('press conference')) {
    category = 'analysis';
  } else if (matchedPlayers.length > 0 && !t.includes('full game highlights') && !t.includes('game highlights') && !t.includes('week ')) {
    category = 'player';
  }
  return { category, matchedPlayers };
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

async function fetchYouTubeChannelFeed(channelId, label) {
  try {
    const xml = await fetchText(`https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`, 7500);
    const doc = xmlParser.parse(xml);
    return asArray(doc?.feed?.entry).map((e) => {
      const videoId = textVal(e['yt:videoId']);
      const title = stripHtml(textVal(e.title));
      if (!videoId || !title) return null;
      const lower = title.toLowerCase();
      if (!LIONS_KEYWORDS.some((k) => lower.includes(k))) return null;
      const { category, matchedPlayers } = classifyLionsVideo(title, label);
      return {
        videoId,
        title,
        channel: stripHtml(textVal(e.author?.name)) || label,
        publishedAt: parseDateSafe(e.published),
        publishedLabel: '',
        duration: '',
        views: '',
        thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        url: `https://www.youtube.com/watch?v=${videoId}`,
        category,
        players: matchedPlayers
      };
    }).filter(Boolean);
  } catch {
    return [];
  }
}

async function searchYouTubeLive(query, maxItems = 12) {
  try {
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&sp=EgIIBA%253D%253D`;
    const html = await fetchText(url, 9000);
    const marker = 'var ytInitialData = ';
    const startIdx = html.indexOf(marker);
    if (startIdx < 0) return [];
    const sub = html.slice(startIdx + marker.length);
    const endIdx = sub.indexOf(';</script>');
    if (endIdx < 0) return [];
    const data = JSON.parse(sub.slice(0, endIdx));
    const sections = data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];
    const videos = [];

    for (const sec of sections) {
      for (const item of sec?.itemSectionRenderer?.contents || []) {
        const vr = item.videoRenderer;
        if (!vr || !vr.videoId) continue;
        const title = vr.title?.runs?.map((r) => r.text).join('') || '';
        const channel = vr.ownerText?.runs?.[0]?.text || 'YouTube';
        const publishedLabel = vr.publishedTimeText?.simpleText || '';
        if (!title) continue;
        const { category, matchedPlayers } = classifyLionsVideo(title, channel);
        videos.push({
          videoId: vr.videoId,
          title,
          channel,
          publishedAt: estimateDateFromRelative(publishedLabel),
          publishedLabel,
          duration: vr.lengthText?.simpleText || '',
          views: vr.shortViewCountText?.simpleText || '',
          thumbnail: `https://i.ytimg.com/vi/${vr.videoId}/hqdefault.jpg`,
          url: `https://www.youtube.com/watch?v=${vr.videoId}`,
          category,
          players: matchedPlayers
        });
        if (videos.length >= maxItems) break;
      }
      if (videos.length >= maxItems) break;
    }
    return videos;
  } catch {
    return [];
  }
}

function parseDurationMinutes(dur) {
  if (!dur) return 0;
  const parts = String(dur).trim().split(':').map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 3) return parts[0] * 60 + parts[1];
  if (parts.length === 2) return parts[0];
  return 0;
}

async function fetchLionsVideos() {
  const all = (await Promise.all([
    fetchYouTubeChannelFeed('UCDVYQ4Zhbm3S2dlz7P1GBDg', 'NFL'),
    fetchOfficialChannelRss('UCv5J06V-ESk5_1uriG65f3w', 'Detroit Lions', { maxItems: 10 }),
    searchYouTubeLive('Detroit Lions highlights NFL 2026', 12),
    searchYouTubeLive('Jahmyr Gibbs OR Amon-Ra St. Brown OR Jared Goff OR Aidan Hutchinson highlights', 10),
    searchYouTubeLive('Detroit Lions film breakdown postgame', 8)
  ])).flat();

  const seen = new Set();
  const deduped = [];
  for (const v of all) {
    if (!v.videoId || seen.has(v.videoId)) continue;
    const lower = `${v.title} ${v.channel}`.toLowerCase();
    if (!v.fromRss && !LIONS_KEYWORDS.some((k) => lower.includes(k))) continue;
    if (v.category !== 'analysis' && parseDurationMinutes(v.duration) >= 25) continue;
    seen.add(v.videoId);
    deduped.push(v);
  }
  const curated = curateTeamVideos(deduped, { maxItems: 30 });
  return {
    videos: curated,
    playerFilters: LIONS_HIGHLIGHT_PLAYERS,
    updatedAt: new Date().toISOString()
  };
}

// 3. PODCASTS (Lions Shows + National NFL Shows w/ Timestamp Segment Extractor)
function timestampToSeconds(tsStr) {
  const parts = tsStr.split(':').map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return 0;
}

function extractLionsSegments(title, rawDescription) {
  const clean = stripHtml(rawDescription);
  const lines = clean.split(/\r?\n|(?=\(?\b\d{1,2}:\d{2}(?::\d{2})?\)?)/).map((l) => l.trim()).filter(Boolean);
  const segments = [];
  const seenSec = new Set();
  const tsRegex = /(?:[\(\[]?)(\d{1,2}:\d{2}(?::\d{2})?)(?:[\)\]]?)/;

  for (const line of lines) {
    const lower = line.toLowerCase();
    if (!LIONS_KEYWORDS.some((k) => lower.includes(k))) continue;
    const match = line.match(tsRegex);
    if (match) {
      const tsLabel = match[1];
      const seconds = timestampToSeconds(tsLabel);
      if (seenSec.has(seconds)) continue;
      seenSec.add(seconds);
      segments.push({
        timestamp: tsLabel,
        seconds,
        label: line.replace(tsRegex, '').replace(/^[\s\-–—:•|]+/, '').slice(0, 140) || 'Lions discussion segment'
      });
    }
  }

  const fullLower = `${title} ${clean}`.toLowerCase();
  const matchedTerms = LIONS_KEYWORDS.filter((k) => fullLower.includes(k));
  return {
    mentionsLions: matchedTerms.length > 0,
    matchedTerms: matchedTerms.slice(0, 4),
    segments: segments.slice(0, 5)
  };
}

function formatDuration(raw) {
  if (!raw) return '';
  const str = String(raw).trim();
  const secs = str.includes(':') ? timestampToSeconds(str) : Number(str);
  if (!Number.isFinite(secs) || secs <= 0) return '';
  const h = Math.floor(secs / 3600);
  const m = Math.max(1, Math.round((secs % 3600) / 60));
  if (h > 0 && m === 60) return `${h + 1}h`;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

async function resolveLionsPodcasts() {
  if (lionsPodCache && (Date.now() - lionsPodCachedAt) < 12 * 3600 * 1000) return lionsPodCache;
  const ids = LIONS_PODCAST_SHOWS.map((s) => s.appleId).join(',');
  try {
    const res = await fetch(`https://itunes.apple.com/lookup?id=${ids}`, {
      headers: { 'User-Agent': UA },
      signal: AbortSignal.timeout(9000)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const byId = new Map();
    for (const r of data.results || []) {
      byId.set(String(r.collectionId || r.trackId), {
        feedUrl: r.feedUrl,
        artwork: r.artworkUrl600 || r.artworkUrl100 || '',
        collectionViewUrl: r.collectionViewUrl || ''
      });
    }
    const resolved = LIONS_PODCAST_SHOWS.map((s) => ({ ...s, ...(byId.get(s.appleId) || {}) })).filter((s) => s.feedUrl);
    if (resolved.length > 0) {
      lionsPodCache = resolved;
      lionsPodCachedAt = Date.now();
      return resolved;
    }
  } catch (err) {
    console.warn('[Lions Pods] iTunes lookup warning:', err.message);
  }
  return lionsPodCache || [];
}

async function fetchLionsPodcasts() {
  const shows = await resolveLionsPodcasts();
  const batches = await Promise.all(shows.map(async (show) => {
    try {
      const xml = await fetchText(show.feedUrl, 8500);
      const doc = xmlParser.parse(xml);
      const channel = doc?.rss?.channel;
      if (!channel) return [];
      const items = asArray(channel.item).slice(0, show.type === 'team' ? 6 : 18);
      const out = [];
      for (const item of items) {
        const title = stripHtml(textVal(item.title));
        const rawDesc = textVal(item['content:encoded'] || item.description || item['itunes:summary']);
        const description = stripHtml(rawDesc).slice(0, 320);
        const audioUrl = item.enclosure?.['@_url'] || '';
        const link = textVal(item.link) || show.collectionViewUrl || '';
        const pubDate = parseDateSafe(item.pubDate);
        const duration = formatDuration(item['itunes:duration']);
        const artwork = item['itunes:image']?.['@_href'] || show.artwork || channel['itunes:image']?.['@_href'] || '';
        if (!title) continue;

        const analysis = extractLionsSegments(title, rawDesc);
        if (show.type === 'national' && !analysis.mentionsLions) continue;

        out.push({
          showName: show.name,
          hosts: show.hosts,
          type: show.type,
          title,
          description,
          audioUrl,
          link,
          pubDate,
          duration,
          artwork,
          segments: analysis.segments,
          matchedTerms: analysis.matchedTerms
        });
      }
      return out;
    } catch {
      return [];
    }
  }));

  const all = batches.flat();
  return {
    shows: shows.map((s) => ({ name: s.name, hosts: s.hosts, type: s.type, artwork: s.artwork, appleUrl: s.collectionViewUrl })),
    teamEpisodes: all.filter((e) => e.type === 'team').sort((a, b) => new Date(b.pubDate) - new Date(a.pubDate)).slice(0, 20),
    nationalMentions: all.filter((e) => e.type === 'national').sort((a, b) => new Date(b.pubDate) - new Date(a.pubDate)).slice(0, 18),
    updatedAt: new Date().toISOString()
  };
}

// 4. SOCIALS — r/detroitlions (Memes!), Trade/Roster Rumors, Bluesky
function classifyRedditPost(post) {
  const text = `${post.title} ${post.flair || ''}`.toLowerCase();
  if (text.includes('game thread') || text.includes('post game') || text.includes('post-game') || text.includes('wake up')) return 'gamethread';
  if (text.includes('trade') || text.includes('sign') || text.includes('rumor') || text.includes('extension') || text.includes('cap') || text.includes('draft')) return 'trade';
  if (text.includes('meme') || text.includes('shitpost') || text.includes('ftp') || post.isImage || post.isVideo) return 'meme';
  return 'discussion';
}

async function fetchRedditDetroitLions() {
  try {
    const res = await fetch('https://www.reddit.com/r/detroitlions/hot.json?limit=35&raw_json=1', {
      headers: { 'User-Agent': 'web:detroit-sports-hub:v1.0 (by /u/pistonscorner_app)' },
      signal: AbortSignal.timeout(8000)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const posts = (data?.data?.children || []).map((c) => c.data).filter((p) => p && p.title).map((p) => {
      const isImage = p.post_hint === 'image' || /\.(jpg|jpeg|png|gif|webp)$/i.test(p.url || '');
      const isVideo = Boolean(p.is_video) || p.post_hint === 'hosted:video';
      const previewImg = p.preview?.images?.[0]?.source?.url || (p.thumbnail && p.thumbnail.startsWith('http') ? p.thumbnail : '');
      const obj = {
        id: p.id,
        title: p.title,
        author: p.author ? `u/${p.author}` : '',
        flair: p.link_flair_text || '',
        score: p.score || 0,
        comments: p.num_comments || 0,
        createdAt: new Date((p.created_utc || 0) * 1000).toISOString(),
        url: `https://www.reddit.com${p.permalink}`,
        selftext: (p.selftext || '').slice(0, 220),
        thumbnail: previewImg,
        isImage,
        isVideo,
        stickied: Boolean(p.stickied)
      };
      obj.category = classifyRedditPost(obj);
      return obj;
    });
    if (posts.length > 0) return posts;
  } catch (err) {
    console.warn('[Lions Reddit] JSON failed, RSS fallback:', err.message);
  }

  const rssItems = await fetchRssItems('https://www.reddit.com/r/detroitlions/hot/.rss?limit=30', 'r/detroitlions', 'reddit');
  return rssItems.map((r, i) => {
    const obj = {
      id: `lrss_${i}`,
      title: r.title,
      author: r.author || 'r/detroitlions',
      flair: '',
      score: null,
      comments: null,
      createdAt: r.pubDate,
      url: r.link,
      selftext: r.description.slice(0, 200),
      thumbnail: r.image || '',
      isImage: false,
      isVideo: false,
      stickied: false
    };
    obj.category = classifyRedditPost(obj);
    return obj;
  });
}

async function fetchLionsBluesky() {
  try {
    const res = await fetch(
      'https://public.api.bsky.app/xrpc/app.bsky.app.feed.searchPosts?q=Detroit+Lions&limit=18&sort=latest',
      { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(7000) }
    );
    if (!res.ok) return [];
    const data = await res.json();
    return (data.posts || []).map((p) => {
      const rkey = (p.uri || '').split('/').pop();
      const handle = p.author?.handle || '';
      return {
        id: p.cid || rkey,
        authorName: p.author?.displayName || handle,
        handle: `@${handle}`,
        text: p.record?.text || '',
        createdAt: p.record?.createdAt || p.indexedAt || '',
        likes: p.likeCount || 0,
        reposts: p.repostCount || 0,
        url: handle && rkey ? `https://bsky.app/profile/${handle}/post/${rkey}` : 'https://bsky.app/search?q=Detroit+Lions'
      };
    }).filter((p) => p.text);
  } catch {
    return [];
  }
}

async function fetchLionsTradeRumors() {
  const [pfr, googleTrade] = await Promise.all([
    fetchRssItems('https://www.profootballrumors.com/detroit-lions/feed', 'Pro Football Rumors', 'rumor'),
    fetchRssItems(
      'https://news.google.com/rss/search?q=%22Detroit+Lions%22+(trade+OR+extension+OR+rumor+OR+signing+OR+draft)+when:21d&hl=en-US&gl=US&ceid=US:en',
      'NFL Rumor Wire',
      'rumor'
    )
  ]);
  const seen = new Set();
  const out = [];
  for (const item of [...pfr, ...googleTrade]) {
    const k = item.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 48);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(item);
  }
  return out.sort((a, b) => new Date(b.pubDate) - new Date(a.pubDate)).slice(0, 20);
}

async function fetchLionsSocials() {
  const [reddit, bluesky, tradeRumors] = await Promise.all([
    fetchRedditDetroitLions(),
    fetchLionsBluesky(),
    fetchLionsTradeRumors()
  ]);
  return {
    reddit,
    bluesky,
    tradeRumors,
    beatDirectory: LIONS_BEAT_REPORTERS,
    updatedAt: new Date().toISOString()
  };
}

module.exports = {
  fetchLionsNews,
  fetchLionsVideos,
  fetchLionsPodcasts,
  fetchLionsSocials,
  LIONS_BEAT_REPORTERS
};
