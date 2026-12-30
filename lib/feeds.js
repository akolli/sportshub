// Live Aggregator for Pistons News, YouTube Video Hub, Pistons + National Podcasts (with Timestamp Extractor), & Socials/Reddit/Trade Gossip

const { XMLParser } = require('fast-xml-parser');
const { curateTeamVideos } = require('./videoQuality');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  trimValues: true,
  processEntities: { enabled: true, maxTotalExpansions: 50000, maxEntityCount: 50000 }
});

const PISTONS_KEYWORDS = [
  'pistons', 'detroit', 'cade cunningham', 'cunningham', 'jalen duren', 'duren',
  'ausar thompson', 'ron holland', 'duncan robinson', 'isaiah joe', 'john collins',
  'daniss jenkins', 'kevin huerter', 'ebuka okorie', 'bickerstaff', 'trajan langdon',
  'motor city', 'little caesars arena'
];

const ROSTER_HIGHLIGHT_NAMES = [
  'Cade Cunningham', 'Ausar Thompson', 'Jalen Duren', 'John Collins',
  'Duncan Robinson', 'Isaiah Joe', 'Ron Holland', 'Kevin Huerter',
  'Daniss Jenkins', 'Paul Reed', 'Ebuka Okorie', 'Chaz Lanier', 'Javonte Green'
];

// Curated Apple Podcasts IDs resolved dynamically to live RSS feeds via iTunes Lookup API
const PODCAST_SHOWS = [
  // Dedicated Detroit Pistons shows
  { appleId: '1610177375', name: 'The Pistons Pulse', hosts: 'Omari Sankofa II & Bryce Simon', type: 'pistons' },
  { appleId: '1139238555', name: 'Locked On Pistons', hosts: 'Ku Khahil', type: 'pistons' },
  { appleId: '1731938306', name: 'Pistons Talk Podcast', hosts: 'Anthony', type: 'pistons' },
  { appleId: '1458303230', name: 'Driving to the Basket', hosts: 'Detroit Pistons Podcast', type: 'pistons' },
  // National NBA podcasts scanned for Pistons mentions & segment timestamps
  { appleId: '1805478723', name: 'The Zach Lowe Show', hosts: 'Zach Lowe', type: 'national' },
  { appleId: '1043699613', name: 'The Bill Simmons Podcast', hosts: 'Bill Simmons', type: 'national' },
  { appleId: '293376147', name: 'Brian Windhorst & The Hoop Collective', hosts: 'Brian Windhorst, Tim MacMahon & Tim Bontemps', type: 'national' },
  { appleId: '1468409996', name: 'No Dunks', hosts: 'Skeets, Tas, Trey & JD', type: 'national' },
  { appleId: '1317853625', name: 'The Mismatch', hosts: 'Chris Vernon & David Jacoby', type: 'national' },
  { appleId: '1024389633', name: 'Hardwood Knocks', hosts: 'Dan Favale & Grant Hughes', type: 'national' }
];

const BEAT_REPORTERS = [
  { name: 'Omari Sankofa II', outlet: 'Detroit Free Press', role: 'Pistons Beat Writer', x: 'https://x.com/omarisankofa', bsky: 'https://bsky.app/search?q=omari+sankofa+pistons' },
  { name: 'Rod Beard', outlet: 'The Detroit News', role: 'Pistons Beat Writer', x: 'https://x.com/detnewsRodBeard', bsky: 'https://bsky.app/search?q=rod+beard+pistons' },
  { name: 'Hunter Patterson', outlet: 'The Athletic', role: 'Pistons Beat Writer', x: 'https://x.com/HunterPatterson', bsky: 'https://bsky.app/search?q=hunter+patterson+pistons' },
  { name: 'Kory Woods', outlet: 'MLive', role: 'Pistons Beat Reporter', x: 'https://x.com/KoryEWoods', bsky: 'https://bsky.app/search?q=kory+woods+pistons' },
  { name: 'Bryce Simon', outlet: 'Motor City Hoops', role: 'Film Analyst & Co-Host', x: 'https://x.com/MotorCityHoops', bsky: 'https://bsky.app/search?q=motor+city+hoops+pistons' },
  { name: 'Ku Khahil', outlet: 'Locked On Pistons', role: 'Daily Host & Analyst', x: 'https://x.com/KuKhahil', bsky: 'https://bsky.app/search?q=ku+khahil+pistons' },
  { name: 'Eric Vincent', outlet: 'ClutchPoints', role: 'Pistons Beat Reporter', x: 'https://x.com/EricVincentNBA', bsky: 'https://bsky.app/search?q=detroit+pistons' }
];

let podcastFeedUrlCache = null;
let podcastFeedUrlCachedAt = 0;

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

function asArray(val) {
  if (!val) return [];
  return Array.isArray(val) ? val : [val];
}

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
      return asArray(channel.item).map((item) => {
        const title = stripHtml(textVal(item.title));
        const link = textVal(item.link);
        const pubDate = parseDateSafe(item.pubDate || item['dc:date']);
        const description = stripHtml(textVal(item.description || item['content:encoded'])).slice(0, 320);
        const author = stripHtml(textVal(item['dc:creator'] || item.author || item.source?.['#text'] || sourceName));
        const image = item['media:content']?.['@_url'] || item['media:thumbnail']?.['@_url'] || item.enclosure?.['@_url'] || '';
        return {
          title,
          link,
          pubDate,
          description,
          source: stripHtml(textVal(item.source)) || sourceName,
          author,
          tier,
          image: typeof image === 'string' && image.startsWith('http') ? image : ''
        };
      }).filter((x) => x.title && x.link);
    }

    if (feed) {
      return asArray(feed.entry).map((entry) => {
        const links = asArray(entry.link);
        const altLink = links.find((l) => l['@_rel'] === 'alternate') || links[0];
        const link = typeof altLink === 'string' ? altLink : (altLink?.['@_href'] || '');
        return {
          title: stripHtml(textVal(entry.title)),
          link,
          pubDate: parseDateSafe(entry.published || entry.updated),
          description: stripHtml(textVal(entry.summary || entry.content)).slice(0, 320),
          source: sourceName,
          author: stripHtml(textVal(entry.author?.name || sourceName)),
          tier,
          image: entry['media:group']?.['media:thumbnail']?.['@_url'] || ''
        };
      }).filter((x) => x.title && x.link);
    }
  } catch (err) {
    console.warn(`[RSS] Failed ${sourceName} (${url}):`, err.message);
  }
  return [];
}

// ---------- 1. NEWS AGGREGATOR ----------
async function fetchPistonsNews() {
  const sources = [
    // ESPN Pistons JSON News API
    (async () => {
      try {
        const res = await fetch('https://site.api.espn.com/apis/site/v2/sports/basketball/nba/news?team=8&limit=20', {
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
          author: a.byline || 'ESPN NBA',
          tier: 'national',
          image: a.images?.[0]?.url || ''
        }));
      } catch {
        return [];
      }
    })(),
    // Trusted Detroit Beat Writers via Google News RSS (Free Press, Detroit News, MLive, Athletic, CBS Detroit)
    fetchRssItems(
      'https://news.google.com/rss/search?q=%22Detroit+Pistons%22+(site:freep.com+OR+site:detroitnews.com+OR+site:mlive.com+OR+site:nytimes.com/athletic+OR+site:cbsnews.com/detroit)+when:14d&hl=en-US&gl=US&ceid=US:en',
      'Detroit Beat',
      'beat'
    ),
    // Detroit Bad Boys RSS
    fetchRssItems('https://www.detroitbadboys.com/rss/index.xml', 'Detroit Bad Boys', 'beat'),
    // Hoops Rumors Pistons RSS
    fetchRssItems('https://www.hoopsrumors.com/detroit-pistons/feed', 'Hoops Rumors', 'rumor'),
    // The Athletic Pistons RSS
    fetchRssItems('https://www.nytimes.com/athletic/rss/nba/pistons/', 'The Athletic', 'beat'),
    // General fresh Detroit Pistons Google News fallback
    fetchRssItems(
      'https://news.google.com/rss/search?q=%22Detroit+Pistons%22+NBA+when:7d&hl=en-US&gl=US&ceid=US:en',
      'NBA Wire',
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

    // Refine tier based on source name
    let tier = item.tier;
    const srcLower = (item.source || '').toLowerCase();
    const titleLower = item.title.toLowerCase();
    if (srcLower.includes('free press') || srcLower.includes('detroit news') || srcLower.includes('mlive') || srcLower.includes('athletic') || srcLower.includes('detroit bad boys')) {
      tier = 'beat';
    } else if (srcLower.includes('rumor') || titleLower.includes('trade') || titleLower.includes('rumor') || titleLower.includes('target')) {
      tier = 'rumor';
    }

    // Clean Google News trailing " - Source Name" from title
    let cleanTitle = item.title;
    const dashIdx = cleanTitle.lastIndexOf(' - ');
    if (dashIdx > 25 && cleanTitle.length - dashIdx < 45) {
      cleanTitle = cleanTitle.slice(0, dashIdx).trim();
    }

    deduped.push({ ...item, title: cleanTitle, tier });
  }

  deduped.sort((a, b) => new Date(b.pubDate) - new Date(a.pubDate));
  return {
    articles: deduped.slice(0, 40),
    reporters: BEAT_REPORTERS,
    updatedAt: new Date().toISOString()
  };
}

// ---------- 2. VIDEO HUB (YouTube RSS + Live YouTube Search Parser) ----------
function classifyVideo(title, channelName) {
  const t = `${title} ${channelName}`.toLowerCase();
  const matchedPlayers = ROSTER_HIGHLIGHT_NAMES.filter((name) => {
    const parts = name.toLowerCase().split(' ');
    return t.includes(name.toLowerCase()) || (parts[1] && parts[1].length > 4 && t.includes(parts[1]));
  });

  let category = 'match';
  if (t.includes('podcast') || t.includes('postgame') || t.includes('film') || t.includes('breakdown') || t.includes('reaction') || t.includes('locked on')) {
    category = 'analysis';
  } else if (matchedPlayers.length > 0 && !t.includes('full game highlights') && !t.includes('game highlights')) {
    category = 'player';
  } else if (t.includes('highlights') || t.includes('vs') || t.includes('at ') || t.includes('full game')) {
    category = 'match';
  }

  return { category, matchedPlayers };
}

async function fetchYouTubeChannelFeed(channelId, label, filterPistons = true) {
  try {
    const xml = await fetchText(`https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`, 7500);
    const doc = xmlParser.parse(xml);
    const entries = asArray(doc?.feed?.entry);
    const out = [];

    for (const e of entries) {
      const videoId = textVal(e['yt:videoId']);
      const title = stripHtml(textVal(e.title));
      if (!videoId || !title) continue;
      const lower = title.toLowerCase();
      if (filterPistons && !PISTONS_KEYWORDS.some((k) => lower.includes(k))) continue;

      const { category, matchedPlayers } = classifyVideo(title, label);
      out.push({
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
      });
    }
    return out;
  } catch (err) {
    console.warn(`[YouTube RSS] ${label} failed:`, err.message);
    return [];
  }
}

async function searchYouTubeLive(query, maxItems = 12) {
  try {
    // sp=CAISBAgCEAE%253D -> sort by upload date / recent videos; plain search sorted by relevance/recent works reliably too
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&sp=EgIIBA%253D%253D`; // This week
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
      const items = sec?.itemSectionRenderer?.contents || [];
      for (const item of items) {
        const vr = item.videoRenderer;
        if (!vr || !vr.videoId) continue;
        const title = vr.title?.runs?.map((r) => r.text).join('') || '';
        const channel = vr.ownerText?.runs?.[0]?.text || vr.longBylineText?.runs?.[0]?.text || 'YouTube';
        const publishedLabel = vr.publishedTimeText?.simpleText || '';
        const duration = vr.lengthText?.simpleText || '';
        const views = vr.shortViewCountText?.simpleText || vr.viewCountText?.simpleText || '';

        if (!title) continue;
        const { category, matchedPlayers } = classifyVideo(title, channel);
        videos.push({
          videoId: vr.videoId,
          title,
          channel,
          publishedAt: estimateDateFromRelative(publishedLabel),
          publishedLabel,
          duration,
          views,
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
  } catch (err) {
    console.warn(`[YouTube Search] "${query}" failed:`, err.message);
    return [];
  }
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
  if (parts.length === 3) return parts[0] * 60 + parts[1];
  if (parts.length === 2) return parts[0];
  return 0;
}

async function fetchPistonsVideos() {
  const tasks = [
    fetchYouTubeChannelFeed('UCWJ2lWNubArHWmf3FIHbfcQ', 'NBA', true),
    fetchYouTubeChannelFeed('UCqQo7ewe87aYAe7ub5U0LTA', 'House of Highlights', true),
    searchYouTubeLive('Detroit Pistons full game highlights', 12),
    searchYouTubeLive('Cade Cunningham OR Ausar Thompson OR Jalen Duren highlights Pistons', 10),
    searchYouTubeLive('Detroit Pistons player highlights', 8)
  ];

  const all = (await Promise.all(tasks)).flat();
  const seen = new Set();
  const deduped = [];
  for (const v of all) {
    if (!v.videoId || seen.has(v.videoId)) continue;
    // Skip clearly irrelevant videos or spammy full-game reuploads (>25m highlights)
    const lower = `${v.title} ${v.channel}`.toLowerCase();
    if (!PISTONS_KEYWORDS.some((k) => lower.includes(k))) continue;
    if (v.category !== 'analysis' && parseDurationMinutes(v.duration) >= 25) continue;
    seen.add(v.videoId);
    deduped.push(v);
  }

  const curated = curateTeamVideos(deduped, { maxItems: 30 });
  return {
    videos: curated,
    playerFilters: ROSTER_HIGHLIGHT_NAMES.slice(0, 10),
    updatedAt: new Date().toISOString()
  };
}

// ---------- 3. PODCASTS (Pistons Shows + National NBA Shows w/ Timestamp Segment Extractor) ----------
function timestampToSeconds(tsStr) {
  const parts = tsStr.split(':').map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return 0;
}

function extractPistonsSegments(title, rawDescription) {
  const clean = stripHtml(rawDescription);
  const lines = clean.split(/\r?\n|(?=\(?\b\d{1,2}:\d{2}(?::\d{2})?\)?)/).map((l) => l.trim()).filter(Boolean);
  const segments = [];
  const seenSec = new Set();

  // Match timestamps like (42:15), [1:08:30], 42:15 -, 1:05:10:
  const tsRegex = /(?:[\(\[]?)(\d{1,2}:\d{2}(?::\d{2})?)(?:[\)\]]?)/;

  for (const line of lines) {
    const lower = line.toLowerCase();
    if (!PISTONS_KEYWORDS.some((k) => lower.includes(k))) continue;
    const match = line.match(tsRegex);
    if (match) {
      const tsLabel = match[1];
      const seconds = timestampToSeconds(tsLabel);
      if (seenSec.has(seconds)) continue;
      seenSec.add(seconds);
      segments.push({
        timestamp: tsLabel,
        seconds,
        label: line.replace(tsRegex, '').replace(/^[\s\-–—:•|]+/, '').slice(0, 140) || 'Pistons discussion segment'
      });
    }
  }

  // Also check if Pistons are mentioned in episode title/body even without explicit timestamps
  const fullLower = `${title} ${clean}`.toLowerCase();
  const matchedTerms = PISTONS_KEYWORDS.filter((k) => fullLower.includes(k));
  const mentionsPistons = matchedTerms.length > 0;

  return {
    mentionsPistons,
    matchedTerms: matchedTerms.slice(0, 4),
    segments: segments.slice(0, 5)
  };
}

async function resolvePodcastFeedUrls() {
  if (podcastFeedUrlCache && (Date.now() - podcastFeedUrlCachedAt) < 12 * 3600 * 1000) {
    return podcastFeedUrlCache;
  }
  const ids = PODCAST_SHOWS.map((s) => s.appleId).join(',');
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
    const resolved = PODCAST_SHOWS.map((show) => {
      const meta = byId.get(show.appleId) || {};
      return { ...show, ...meta };
    }).filter((s) => s.feedUrl);
    if (resolved.length > 0) {
      podcastFeedUrlCache = resolved;
      podcastFeedUrlCachedAt = Date.now();
      return resolved;
    }
  } catch (err) {
    console.warn('[Podcasts] iTunes lookup warning:', err.message);
  }
  return podcastFeedUrlCache || [];
}

function formatDuration(raw) {
  if (!raw) return '';
  const str = String(raw).trim();
  let secs = 0;
  if (str.includes(':')) {
    secs = timestampToSeconds(str);
  } else {
    secs = Number(str);
  }
  if (!Number.isFinite(secs) || secs <= 0) return '';
  const h = Math.floor(secs / 3600);
  const m = Math.max(1, Math.round((secs % 3600) / 60));
  if (h > 0 && m === 60) return `${h + 1}h`;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

async function fetchSinglePodcast(show) {
  try {
    const xml = await fetchText(show.feedUrl, 8500);
    const doc = xmlParser.parse(xml);
    const channel = doc?.rss?.channel;
    if (!channel) return [];

    const items = asArray(channel.item).slice(0, show.type === 'pistons' ? 6 : 18);
    const episodes = [];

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

      if (show.type === 'national') {
        const analysis = extractPistonsSegments(title, rawDesc);
        if (!analysis.mentionsPistons) continue;
        episodes.push({
          showName: show.name,
          hosts: show.hosts,
          type: 'national',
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
      } else {
        const analysis = extractPistonsSegments(title, rawDesc);
        episodes.push({
          showName: show.name,
          hosts: show.hosts,
          type: 'pistons',
          title,
          description,
          audioUrl,
          link,
          pubDate,
          duration,
          artwork,
          segments: analysis.segments,
          matchedTerms: []
        });
      }
    }
    return episodes;
  } catch (err) {
    console.warn(`[Podcasts] ${show.name} RSS failed:`, err.message);
    return [];
  }
}

async function fetchPistonsPodcasts() {
  const shows = await resolvePodcastFeedUrls();
  const batches = await Promise.all(shows.map(fetchSinglePodcast));
  const all = batches.flat();

  const pistonsEpisodes = all
    .filter((e) => e.type === 'pistons')
    .sort((a, b) => new Date(b.pubDate) - new Date(a.pubDate))
    .slice(0, 20);

  const nationalMentions = all
    .filter((e) => e.type === 'national')
    .sort((a, b) => new Date(b.pubDate) - new Date(a.pubDate))
    .slice(0, 18);

  return {
    shows: shows.map((s) => ({
      name: s.name,
      hosts: s.hosts,
      type: s.type,
      artwork: s.artwork,
      appleUrl: s.collectionViewUrl
    })),
    pistonsEpisodes,
    nationalMentions,
    updatedAt: new Date().toISOString()
  };
}

// ---------- 4. SOCIALS, REDDIT (r/DetroitPistons), MEMES & TRADE GOSSIP ----------
function classifyRedditPost(post) {
  const text = `${post.title} ${post.flair || ''}`.toLowerCase();
  if (text.includes('game thread') || text.includes('post game') || text.includes('post-game') || text.includes('pregame')) {
    return 'gamethread';
  }
  if (text.includes('trade') || text.includes('rumor') || text.includes('report') || text.includes('target') || text.includes('deadline') || text.includes('cap') || text.includes('mock')) {
    return 'trade';
  }
  if (text.includes('meme') || text.includes('shitpost') || text.includes('funny') || text.includes('humor') || post.isImage || post.isVideo) {
    return 'meme';
  }
  return 'discussion';
}

async function fetchRedditDetroitPistons() {
  // Try Reddit JSON API first (hot + rising), with RSS fallback if rate-limited
  try {
    const res = await fetch('https://www.reddit.com/r/DetroitPistons/hot.json?limit=35&raw_json=1', {
      headers: { 'User-Agent': 'web:pistons-corner:v1.0 (by /u/pistonscorner_app)' },
      signal: AbortSignal.timeout(8000)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const posts = (data?.data?.children || [])
      .map((c) => c.data)
      .filter((p) => p && p.title)
      .map((p) => {
        const isImage = p.post_hint === 'image' || /\.(jpg|jpeg|png|gif|webp)$/i.test(p.url || '');
        const isVideo = Boolean(p.is_video) || p.post_hint === 'hosted:video' || p.post_hint === 'rich:video';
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
          externalUrl: p.url || '',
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
    console.warn('[Reddit] JSON failed, trying RSS fallback:', err.message);
  }

  // RSS Fallback
  const rssItems = await fetchRssItems('https://www.reddit.com/r/DetroitPistons/hot/.rss?limit=30', 'r/DetroitPistons', 'reddit');
  return rssItems.map((r, i) => {
    const obj = {
      id: `rss_${i}`,
      title: r.title,
      author: r.author || 'r/DetroitPistons',
      flair: '',
      score: null,
      comments: null,
      createdAt: r.pubDate,
      url: r.link,
      externalUrl: r.link,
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

async function fetchBlueskyPulse() {
  try {
    const res = await fetch(
      'https://public.api.bsky.app/xrpc/app.bsky.app.feed.searchPosts?q=Detroit+Pistons&limit=18&sort=latest',
      {
        headers: { 'User-Agent': UA, Accept: 'application/json' },
        signal: AbortSignal.timeout(7000)
      }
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
        avatar: p.author?.avatar || '',
        text: p.record?.text || '',
        createdAt: p.record?.createdAt || p.indexedAt || '',
        likes: p.likeCount || 0,
        reposts: p.repostCount || 0,
        replies: p.replyCount || 0,
        url: handle && rkey ? `https://bsky.app/profile/${handle}/post/${rkey}` : 'https://bsky.app/search?q=Detroit+Pistons'
      };
    }).filter((p) => p.text);
  } catch {
    return [];
  }
}

async function fetchTradeGossip() {
  const [hoopsRumors, googleTrade, realgmWire] = await Promise.all([
    fetchRssItems('https://www.hoopsrumors.com/detroit-pistons/feed', 'Hoops Rumors', 'rumor'),
    fetchRssItems(
      'https://news.google.com/rss/search?q=%22Detroit+Pistons%22+(trade+OR+rumor+OR+target+OR+deadline)+when:21d&hl=en-US&gl=US&ceid=US:en',
      'Trade Wire',
      'rumor'
    ),
    fetchRssItems('https://basketball.realgm.com/rss/wiretap/0/0.xml', 'RealGM Wiretap', 'rumor')
  ]);

  const filteredRealGm = realgmWire.filter((item) =>
    PISTONS_KEYWORDS.some((k) => `${item.title} ${item.description}`.toLowerCase().includes(k))
  );

  const combined = [...hoopsRumors, ...filteredRealGm, ...googleTrade];
  const seen = new Set();
  const deduped = [];
  for (const item of combined) {
    const k = item.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 48);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    deduped.push(item);
  }
  deduped.sort((a, b) => new Date(b.pubDate) - new Date(a.pubDate));
  return deduped.slice(0, 20);
}

async function fetchPistonsSocials() {
  const [redditPosts, blueskyPosts, tradeRumors] = await Promise.all([
    fetchRedditDetroitPistons(),
    fetchBlueskyPulse(),
    fetchTradeGossip()
  ]);

  return {
    reddit: redditPosts,
    bluesky: blueskyPosts,
    tradeRumors,
    beatDirectory: BEAT_REPORTERS,
    updatedAt: new Date().toISOString()
  };
}

module.exports = {
  fetchPistonsNews,
  fetchPistonsVideos,
  fetchPistonsPodcasts,
  fetchPistonsSocials,
  BEAT_REPORTERS
};
