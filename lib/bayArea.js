// Golden State Warriors (NBA) & San Francisco 49ers (NFL) Data Module
// Live ESPN odds + Polymarket progression, News, YouTube Highlights, Podcasts (with timestamp extractor),
// Reddit/Bluesky Socials, and 2026-27 / 2026 Salary Cap & Draft Assets.

const { XMLParser } = require('fast-xml-parser');
const { curateTeamVideos, fetchOfficialChannelRss } = require('./videoQuality');
const { americanToImpliedProb, fetchGameSummary } = require('./espn');
const { fetchLionsGameSummary } = require('./lionsEspn');
const {
  safeGetDoc,
  safeSetDoc,
  safeListCollection,
  recordOddsPoint,
  recordFuturesPoint
} = require('./firestore');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  trimValues: true,
  processEntities: { enabled: true, maxTotalExpansions: 50000, maxEntityCount: 50000 }
});

// ================= TEAM CONFIGS =================
const WARRIORS_CFG = {
  id: '9',
  abbr: 'GS',
  name: 'Golden State Warriors',
  shortName: 'Warriors',
  logo: 'https://a.espncdn.com/i/teamlogos/nba/500/gs.png',
  fallbackBroadcast: 'NBC Sports Bay Area',
  radio: '95.7 The Game (KGMZ-FM)',
  keyword: 'warriors',
  conference: 'west'
};

const NINERS_CFG = {
  id: '25',
  abbr: 'SF',
  name: 'San Francisco 49ers',
  shortName: '49ers',
  logo: 'https://a.espncdn.com/i/teamlogos/nfl/500/sf.png',
  radio: 'KNBR 680 / 104.5 FM',
  keyword: '49ers',
  conference: 'nfc'
};

// ================= SHARED HELPERS =================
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

function parseDateSafe(d) {
  if (!d) return new Date(0).toISOString();
  const parsed = new Date(d);
  return Number.isNaN(parsed.getTime()) ? new Date(0).toISOString() : parsed.toISOString();
}

function parseSpreadNum(str) {
  if (typeof str === 'number' && Number.isFinite(str)) return str;
  if (!str) return null;
  const cleaned = String(str).replace(/[^0-9.+-]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function parseMlNum(val) {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (!val) return null;
  const str = String(val).trim().toUpperCase();
  if (str === 'EVEN' || str === 'PK') return 100;
  const n = Number(str.replace(/[^0-9+-]/g, ''));
  return Number.isFinite(n) && n !== 0 ? n : null;
}

function normalizeProvider(name) {
  if (!name) return 'Sportsbook';
  return String(name).replace(/\bDraft\s+Kings\b/gi, 'DraftKings').trim();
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
    console.warn(`[BayArea RSS] Failed ${sourceName}:`, err.message);
  }
  return [];
}

function timestampToSeconds(tsStr) {
  const parts = String(tsStr || '').split(':').map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return 0;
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

function extractSegments(title, rawDescription, keywords, fallbackLabel) {
  const clean = stripHtml(rawDescription);
  const lines = clean.split(/\r?\n|(?=\(?\b\d{1,2}:\d{2}(?::\d{2})?\)?)/).map((l) => l.trim()).filter(Boolean);
  const segments = [];
  const seenSec = new Set();
  const tsRegex = /(?:[\(\[]?)(\d{1,2}:\d{2}(?::\d{2})?)(?:[\)\]]?)/;

  for (const line of lines) {
    const lower = line.toLowerCase();
    if (!keywords.some((k) => lower.includes(k))) continue;
    const match = line.match(tsRegex);
    if (match) {
      const tsLabel = match[1];
      const seconds = timestampToSeconds(tsLabel);
      if (seenSec.has(seconds)) continue;
      seenSec.add(seconds);
      segments.push({
        timestamp: tsLabel,
        seconds,
        label: line.replace(tsRegex, '').replace(/^[\s\-–—:•|]+/, '').slice(0, 140) || fallbackLabel
      });
    }
  }

  const fullLower = `${title} ${clean}`.toLowerCase();
  const matchedTerms = keywords.filter((k) => fullLower.includes(k));
  return {
    mentionsTeam: matchedTerms.length > 0,
    matchedTerms: matchedTerms.slice(0, 4),
    segments: segments.slice(0, 5)
  };
}

const podcastCacheByGroup = new Map();

async function resolveShows(groupKey, showList) {
  const cached = podcastCacheByGroup.get(groupKey);
  if (cached && (Date.now() - cached.ts) < 12 * 3600 * 1000) return cached.shows;
  const ids = showList.map((s) => s.appleId).join(',');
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
    const resolved = showList.map((s) => ({ ...s, ...(byId.get(s.appleId) || {}) })).filter((s) => s.feedUrl);
    if (resolved.length > 0) {
      podcastCacheByGroup.set(groupKey, { shows: resolved, ts: Date.now() });
      return resolved;
    }
  } catch (err) {
    console.warn(`[Podcasts ${groupKey}] iTunes lookup warning:`, err.message);
  }
  return cached?.shows || [];
}

async function fetchSinglePodcast(show, keywords, fallbackLabel) {
  try {
    const xml = await fetchText(show.feedUrl, 8500);
    const doc = xmlParser.parse(xml);
    const channel = doc?.rss?.channel;
    if (!channel) return [];

    const items = asArray(channel.item).slice(0, show.type === 'national' ? 18 : 6);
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

      const analysis = extractSegments(title, rawDesc, keywords, fallbackLabel);
      if (show.type === 'national' && !analysis.mentionsTeam) continue;

      episodes.push({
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
        matchedTerms: show.type === 'national' ? analysis.matchedTerms : []
      });
    }
    return episodes;
  } catch (err) {
    console.warn(`[Podcasts] ${show.name} RSS failed:`, err.message);
    return [];
  }
}

async function searchYouTubeLive(query, maxItems, classifyFn) {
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

        const { category, matchedPlayers } = classifyFn(title, channel);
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

async function fetchYouTubeChannelFeed(channelId, label, keywords, classifyFn) {
  try {
    const xml = await fetchText(`https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`, 7500);
    const doc = xmlParser.parse(xml);
    const entries = asArray(doc?.feed?.entry);
    const out = [];
    for (const e of entries) {
      const videoId = textVal(e['yt:videoId']);
      const title = stripHtml(textVal(e.title));
      if (!videoId || !title) continue;
      if (!keywords.some((k) => title.toLowerCase().includes(k))) continue;
      const { category, matchedPlayers } = classifyFn(title, label);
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
  } catch {
    return [];
  }
}

function classifyRedditPost(post) {
  const text = `${post.title} ${post.flair || ''}`.toLowerCase();
  if (text.includes('game thread') || text.includes('post game') || text.includes('post-game') || text.includes('pregame')) return 'gamethread';
  if (text.includes('trade') || text.includes('rumor') || text.includes('report') || text.includes('target') || text.includes('deadline') || text.includes('cap') || text.includes('draft')) return 'trade';
  if (text.includes('meme') || text.includes('shitpost') || text.includes('funny') || text.includes('humor') || post.isImage || post.isVideo) return 'meme';
  return 'discussion';
}

async function fetchSubreddit(subName) {
  try {
    const res = await fetch(`https://www.reddit.com/r/${subName}/hot.json?limit=35&raw_json=1`, {
      headers: { 'User-Agent': 'web:sportshub:v1.0 (by /u/sportshub_app)' },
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
  } catch { /* fallback to RSS */ }

  const rssItems = await fetchRssItems(`https://www.reddit.com/r/${subName}/hot/.rss?limit=30`, `r/${subName}`, 'reddit');
  return rssItems.map((r, i) => {
    const obj = {
      id: `rss_${i}`,
      title: r.title,
      author: r.author || `r/${subName}`,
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

async function fetchBluesky(query) {
  try {
    const res = await fetch(
      `https://public.api.bsky.app/xrpc/app.bsky.app.feed.searchPosts?q=${encodeURIComponent(query)}&limit=18&sort=latest`,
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
        avatar: p.author?.avatar || '',
        text: p.record?.text || '',
        createdAt: p.record?.createdAt || p.indexedAt || '',
        likes: p.likeCount || 0,
        reposts: p.repostCount || 0,
        replies: p.replyCount || 0,
        url: handle && rkey ? `https://bsky.app/profile/${handle}/post/${rkey}` : `https://bsky.app/search?q=${encodeURIComponent(query)}`
      };
    }).filter((p) => p.text);
  } catch {
    return [];
  }
}

async function fetchPolymarketForTeam({ tagSlug, prefix, matchTerms, outcomeTerms, sportPath }) {
  const results = [];
  const seen = new Set();
  const urls = [
    `https://gamma-api.polymarket.com/events?active=true&closed=false&limit=60&tag_slug=${tagSlug}`,
    `https://gamma-api.polymarket.com/markets?active=true&closed=false&limit=60&tag_slug=${tagSlug}`
  ];

  const payloads = await Promise.all(urls.map(async (url) => {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(5500) });
      if (!res.ok) return [];
      const payload = await res.json();
      return Array.isArray(payload) ? payload : [];
    } catch {
      return [];
    }
  }));

  for (const items of payloads) {
    for (const item of items) {
      const subMarkets = Array.isArray(item.markets) ? item.markets : [item];
      const eventTitle = item.title || '';
      const eventSlug = item.slug || '';

      for (const m of subMarkets) {
        const text = `${eventTitle} ${m.question || ''} ${m.groupItemTitle || ''} ${m.description || ''}`.toLowerCase();
        if (!matchTerms.some((t) => text.includes(t))) continue;

        const id = String(m.id || m.conditionId || m.slug || m.question);
        if (seen.has(id)) continue;
        seen.add(id);

        let outcomes = [];
        let prices = [];
        try {
          outcomes = typeof m.outcomes === 'string' ? JSON.parse(m.outcomes) : (m.outcomes || []);
          prices = typeof m.outcomePrices === 'string' ? JSON.parse(m.outcomePrices) : (m.outcomePrices || []);
        } catch {
          outcomes = [];
          prices = [];
        }

        let prob = null;
        let matchedOutcome = '';
        const tIdx = outcomes.findIndex((o) => outcomeTerms.some((ot) => String(o).toLowerCase().includes(ot)));
        if (tIdx >= 0 && prices[tIdx] !== undefined) {
          prob = Number(prices[tIdx]) * 100;
          matchedOutcome = outcomes[tIdx];
        } else {
          const yesIdx = outcomes.findIndex((o) => String(o).toLowerCase() === 'yes');
          const idx = yesIdx >= 0 ? yesIdx : 0;
          if (prices[idx] !== undefined) {
            prob = Number(prices[idx]) * 100;
            matchedOutcome = outcomes[idx] || 'Yes';
          }
        }
        if (prob === null || !Number.isFinite(prob)) continue;

        const isGame = text.includes(' vs ') || text.includes(' vs. ') || text.includes(' @ ');
        if (!isGame && (prob < 0.2 || prob > 99.8)) continue;

        let category = 'futures';
        if (isGame) category = 'game';
        else if (text.includes('champion') || text.includes('finals') || text.includes('super bowl')) category = 'championship';
        else if (text.includes('western conference') || text.includes('west') || text.includes('nfc')) category = 'conference';
        else if (text.includes('division') || text.includes('pacific')) category = 'division';
        else if (text.includes('playoff')) category = 'playoffs';
        else if (text.includes('mvp') || text.includes('dpoy') || text.includes('opoy') || text.includes('coach')) category = 'awards';

        const oneDayChange = typeof m.oneDayPriceChange === 'number' ? m.oneDayPriceChange * 100 : null;
        const oneWeekChange = typeof m.oneWeekPriceChange === 'number' ? m.oneWeekPriceChange * 100 : null;
        const title = m.groupItemTitle && eventTitle && !outcomeTerms.some((ot) => (m.question || '').toLowerCase().includes(ot))
          ? `${eventTitle}: ${m.groupItemTitle}`
          : (m.question || eventTitle);
        const marketVol = Number(m.volumeNum || m.volume || (subMarkets.length === 1 ? item.volume : 0) || 0);

        results.push({
          marketId: `${prefix}${id}`,
          title,
          category,
          matchedOutcome,
          latestProb: Number(prob.toFixed(1)),
          change24h: oneDayChange,
          oneDayAgoProb: oneDayChange !== null ? Math.max(0.1, Math.min(99.9, prob - oneDayChange)) : null,
          oneWeekAgoProb: oneWeekChange !== null ? Math.max(0.1, Math.min(99.9, prob - oneWeekChange)) : null,
          volume: marketVol,
          url: eventSlug ? `https://polymarket.com/event/${eventSlug}` : `https://polymarket.com/sports/${sportPath}`
        });
      }
    }
  }

  const order = { game: 0, championship: 1, conference: 2, playoffs: 3, division: 4, awards: 5, futures: 6 };
  results.sort((a, b) => (order[a.category] ?? 9) - (order[b.category] ?? 9) || b.volume - a.volume);
  return results.slice(0, 14);
}

// =========================================================================
// 1. GOLDEN STATE WARRIORS (NBA)
// =========================================================================
const WARRIORS_KEYWORDS = [
  'warriors', 'golden state', 'gsw', 'steph curry', 'stephen curry', 'curry',
  'jimmy butler', 'draymond green', 'porzingis', 'moses moody', 'brandin podziemski',
  'podziemski', 'al horford', 'gary payton', 'melton', 'steve kerr', 'chase center', 'dubs'
];

const WARRIORS_ROSTER_HIGHLIGHTS = [
  'Stephen Curry', 'Jimmy Butler', 'Draymond Green', 'Kristaps Porzingis',
  'Moses Moody', 'Brandin Podziemski', 'Al Horford', 'De\'Anthony Melton', 'Gary Payton II'
];

const WARRIORS_PODCAST_SHOWS = [
  { appleId: '1147910296', name: 'Warriors Plus Minus', hosts: 'Tim Kawakami, Marcus Thompson & Anthony Slater', type: 'team' },
  { appleId: '1153873309', name: 'Locked On Warriors', hosts: 'Charlie Walter & Kylen Mills', type: 'team' },
  { appleId: '1296411814', name: 'Light Years: A Warriors Podcast', hosts: 'Sam Esfandiari & Andy Liu', type: 'team' },
  // National NBA shows scanned for Warriors mentions & timestamps
  { appleId: '1805478723', name: 'The Zach Lowe Show', hosts: 'Zach Lowe', type: 'national' },
  { appleId: '1043699613', name: 'The Bill Simmons Podcast', hosts: 'Bill Simmons', type: 'national' },
  { appleId: '293376147', name: 'Brian Windhorst & The Hoop Collective', hosts: 'Brian Windhorst, Tim MacMahon & Tim Bontemps', type: 'national' },
  { appleId: '1468409996', name: 'No Dunks', hosts: 'Skeets, Tas, Trey & JD', type: 'national' }
];

const WARRIORS_REPORTERS = [
  { name: 'Anthony Slater', outlet: 'The Athletic', role: 'Warriors Beat Writer', x: 'https://x.com/anthonyVslater', bsky: 'https://bsky.app/search?q=anthony+slater+warriors' },
  { name: 'Marcus Thompson II', outlet: 'The Athletic', role: 'Bay Area Columnist', x: 'https://x.com/ThompsonScribe', bsky: 'https://bsky.app/search?q=marcus+thompson+warriors' },
  { name: 'Tim Kawakami', outlet: 'The San Francisco Standard', role: 'Bay Area Columnist', x: 'https://x.com/timkawakami', bsky: 'https://bsky.app/search?q=tim+kawakami+warriors' },
  { name: 'Dalton Johnson', outlet: 'NBC Sports Bay Area', role: 'Warriors Insider', x: 'https://x.com/DaltonJ_Johnson', bsky: 'https://bsky.app/search?q=dalton+johnson+warriors' },
  { name: 'Kendra Andrews', outlet: 'ESPN', role: 'Warriors Reporter', x: 'https://x.com/kendra__andrews', bsky: 'https://bsky.app/search?q=kendra+andrews+warriors' },
  { name: 'Monte Poole', outlet: 'NBC Sports Bay Area', role: 'Senior Warriors Insider', x: 'https://x.com/MontePooleNBCS', bsky: 'https://bsky.app/search?q=monte+poole+warriors' }
];

function classifyWarriorsVideo(title, channelName) {
  const t = `${title} ${channelName}`.toLowerCase();
  const matchedPlayers = WARRIORS_ROSTER_HIGHLIGHTS.filter((name) => {
    const parts = name.toLowerCase().split(' ');
    return t.includes(name.toLowerCase()) || (parts[1] && parts[1].length > 4 && t.includes(parts[1]));
  });
  let category = 'match';
  if (t.includes('podcast') || t.includes('postgame') || t.includes('film') || t.includes('breakdown') || t.includes('reaction') || t.includes('locked on')) {
    category = 'analysis';
  } else if (matchedPlayers.length > 0 && !t.includes('full game highlights') && !t.includes('game highlights')) {
    category = 'player';
  }
  return { category, matchedPlayers };
}

async function fetchWarriorsNews() {
  const sources = [
    (async () => {
      try {
        const res = await fetch(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/news?team=${WARRIORS_CFG.id}&limit=20`, {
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
      } catch { return []; }
    })(),
    fetchRssItems(
      'https://news.google.com/rss/search?q=%22Golden+State+Warriors%22+(site:nbcsportsbayarea.com+OR+site:sfchronicle.com+OR+site:mercurynews.com+OR+site:nytimes.com/athletic+OR+site:sfstandard.com)+when:14d&hl=en-US&gl=US&ceid=US:en',
      'Bay Area Beat',
      'beat'
    ),
    fetchRssItems('https://www.goldenstateofmind.com/rss/index.xml', 'Golden State of Mind', 'beat'),
    fetchRssItems('https://www.hoopsrumors.com/golden-state-warriors/feed', 'Hoops Rumors', 'rumor'),
    fetchRssItems(
      'https://news.google.com/rss/search?q=%22Golden+State+Warriors%22+NBA+when:7d&hl=en-US&gl=US&ceid=US:en',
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
    let tier = item.tier;
    const srcLower = (item.source || '').toLowerCase();
    const titleLower = item.title.toLowerCase();
    if (srcLower.includes('nbc sports bay area') || srcLower.includes('chronicle') || srcLower.includes('mercury') || srcLower.includes('athletic') || srcLower.includes('golden state of mind')) {
      tier = 'beat';
    } else if (srcLower.includes('rumor') || titleLower.includes('trade') || titleLower.includes('rumor')) {
      tier = 'rumor';
    }
    let cleanTitle = item.title;
    const dashIdx = cleanTitle.lastIndexOf(' - ');
    if (dashIdx > 25 && cleanTitle.length - dashIdx < 45) cleanTitle = cleanTitle.slice(0, dashIdx).trim();
    deduped.push({ ...item, title: cleanTitle, tier });
  }
  deduped.sort((a, b) => new Date(b.pubDate) - new Date(a.pubDate));
  return { articles: deduped.slice(0, 40), reporters: WARRIORS_REPORTERS, updatedAt: new Date().toISOString() };
}

async function fetchWarriorsVideos() {
  const tasks = [
    fetchYouTubeChannelFeed('UCWJ2lWNubArHWmf3FIHbfcQ', 'NBA', WARRIORS_KEYWORDS, classifyWarriorsVideo),
    fetchYouTubeChannelFeed('UCqQo7ewe87aYAe7ub5U0LTA', 'House of Highlights', WARRIORS_KEYWORDS, classifyWarriorsVideo),
    fetchOfficialChannelRss('UCeYc_OjHs3QNxIjti2whKzg', 'Golden State Warriors', { maxItems: 10, classifyFn: (t) => classifyWarriorsVideo(t) }),
    searchYouTubeLive('Golden State Warriors full game highlights', 12, classifyWarriorsVideo),
    searchYouTubeLive('Stephen Curry OR Jimmy Butler OR Draymond Green highlights Warriors', 10, classifyWarriorsVideo)
  ];
  const all = (await Promise.all(tasks)).flat();
  const seen = new Set();
  const deduped = [];
  for (const v of all) {
    if (!v.videoId || seen.has(v.videoId)) continue;
    const lower = `${v.title} ${v.channel}`.toLowerCase();
    if (!v.fromRss && !WARRIORS_KEYWORDS.some((k) => lower.includes(k))) continue;
    if (v.category !== 'analysis' && parseDurationMinutes(v.duration) >= 25) continue;
    seen.add(v.videoId);
    deduped.push(v);
  }
  return {
    videos: curateTeamVideos(deduped, { maxItems: 30 }),
    playerFilters: WARRIORS_ROSTER_HIGHLIGHTS,
    updatedAt: new Date().toISOString()
  };
}

async function fetchWarriorsPodcasts() {
  const shows = await resolveShows('warriors', WARRIORS_PODCAST_SHOWS);
  const all = (await Promise.all(shows.map((s) => fetchSinglePodcast(s, WARRIORS_KEYWORDS, 'Warriors discussion segment')))).flat();
  const teamEpisodes = all.filter((e) => e.type === 'team').sort((a, b) => new Date(b.pubDate) - new Date(a.pubDate)).slice(0, 20);
  const nationalMentions = all.filter((e) => e.type === 'national').sort((a, b) => new Date(b.pubDate) - new Date(a.pubDate)).slice(0, 18);
  return {
    shows: shows.map((s) => ({ name: s.name, hosts: s.hosts, type: s.type, artwork: s.artwork, appleUrl: s.collectionViewUrl })),
    teamEpisodes,
    pistonsEpisodes: teamEpisodes, // compatibility alias for shared NBA renderer
    nationalMentions,
    updatedAt: new Date().toISOString()
  };
}

async function fetchWarriorsSocials() {
  const [reddit, bluesky, hoopsRumors, googleTrade] = await Promise.all([
    fetchSubreddit('warriors'),
    fetchBluesky('Golden State Warriors'),
    fetchRssItems('https://www.hoopsrumors.com/golden-state-warriors/feed', 'Hoops Rumors', 'rumor'),
    fetchRssItems(
      'https://news.google.com/rss/search?q=%22Golden+State+Warriors%22+(trade+OR+rumor+OR+target+OR+deadline)+when:21d&hl=en-US&gl=US&ceid=US:en',
      'Trade Wire',
      'rumor'
    )
  ]);
  const seen = new Set();
  const tradeRumors = [];
  for (const item of [...hoopsRumors, ...googleTrade]) {
    const k = item.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 48);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    tradeRumors.push(item);
  }
  tradeRumors.sort((a, b) => new Date(b.pubDate) - new Date(a.pubDate));
  return {
    reddit,
    bluesky,
    tradeRumors: tradeRumors.slice(0, 20),
    beatDirectory: WARRIORS_REPORTERS,
    updatedAt: new Date().toISOString()
  };
}

async function collectAndGetWarriorsMarkets(scheduleData, scoreboardData) {
  const candidateGames = [];
  const liveOrToday = scoreboardData?.teamGame || scoreboardData?.pistonsGame;
  if (liveOrToday) {
    candidateGames.push({ id: liveOrToday.id, date: liveOrToday.date, state: liveOrToday.state });
  }
  for (const g of (scheduleData?.upcomingGames || []).slice(0, 5)) {
    if (!candidateGames.some((c) => String(c.id) === String(g.id))) {
      candidateGames.push({ id: g.id, date: g.date, state: g.state });
    }
  }
  if (scheduleData?.lastGame && !candidateGames.some((c) => String(c.id) === String(scheduleData.lastGame.id))) {
    candidateGames.push({ id: scheduleData.lastGame.id, date: scheduleData.lastGame.date, state: 'post' });
  }

  const [polyMarkets, summaries] = await Promise.all([
    fetchPolymarketForTeam({
      tagSlug: 'nba',
      prefix: 'gsw_poly_',
      matchTerms: ['warriors', 'golden state', 'stephen curry', 'steph curry', 'jimmy butler'],
      outcomeTerms: ['warriors', 'golden state'],
      sportPath: 'nba'
    }),
    Promise.all(candidateGames.slice(0, 5).map((g) => fetchGameSummary(g.id).catch(() => null)))
  ]);

  const persistedFutures = await Promise.all(polyMarkets.map((pm) => recordFuturesPoint(pm)));

  const trackedGames = (await Promise.all(summaries.map(async (summary, i) => {
    const cand = candidateGames[i];
    if (!summary) return null;
    const teamComp = summary.competitors.find((c) => String(c.id) === WARRIORS_CFG.id || c.abbr === WARRIORS_CFG.abbr);
    const oppComp = summary.competitors.find((c) => c !== teamComp);
    if (!teamComp || !oppComp) return null;

    const isHome = teamComp.homeAway === 'home';
    const matchup = isHome ? `${oppComp.abbr} @ GS` : `GS @ ${oppComp.abbr}`;
    const primaryBook = summary.pickcenter?.[0] || null;

    if (primaryBook) {
      const providerName = normalizeProvider(primaryBook.provider);
      let teamSpread = null;
      if (primaryBook.spread !== null && primaryBook.spread !== undefined) {
        const raw = Number(primaryBook.spread);
        if (Number.isFinite(raw)) teamSpread = isHome ? raw : -raw;
      }
      const teamMl = parseMlNum(isHome ? primaryBook.homeMl : primaryBook.awayMl);
      const oppMl = parseMlNum(isHome ? primaryBook.awayMl : primaryBook.homeMl);
      const teamWinProb = americanToImpliedProb(teamMl) ?? (isHome ? primaryBook.homeWinPct : primaryBook.awayWinPct) ?? null;

      const matchingPoly = persistedFutures.find((f) =>
        f.category === 'game' &&
        (f.title.toLowerCase().includes(oppComp.name.toLowerCase().split(' ').pop()) ||
         f.title.toLowerCase().includes(oppComp.abbr.toLowerCase()))
      );

      let openSpread = parseSpreadNum(primaryBook.openSpread);
      if (openSpread !== null && !isHome) openSpread = -openSpread;
      const openTotal = parseSpreadNum(primaryBook.openTotal);
      const openTeamMl = parseMlNum(isHome ? primaryBook.openHomeMl : primaryBook.openAwayMl);
      const openOppMl = parseMlNum(isHome ? primaryBook.openAwayMl : primaryBook.openHomeMl);

      const openingPoint = (openSpread !== null || openTotal !== null || openTeamMl !== null) ? {
        spread: openSpread ?? teamSpread,
        total: openTotal ?? primaryBook.overUnder,
        detMl: openTeamMl ?? teamMl,
        oppMl: openOppMl ?? oppMl,
        detWinProb: americanToImpliedProb(openTeamMl) ?? teamWinProb,
        source: `${providerName} (Open)`
      } : null;

      const currentPoint = {
        label: summary.state === 'in' ? 'Live' : (summary.state === 'post' ? 'Close' : 'Current'),
        spread: teamSpread,
        total: primaryBook.overUnder ?? null,
        detMl: teamMl,
        oppMl,
        detWinProb: teamWinProb !== null ? Number(Number(teamWinProb).toFixed(1)) : null,
        polyWinProb: matchingPoly ? matchingPoly.latestProb : null,
        source: providerName
      };

      const record = await recordOddsPoint({
        gameId: `gsw_${summary.id}`,
        matchup,
        gameDate: summary.date || cand.date,
        opponent: oppComp.name,
        opponentAbbr: oppComp.abbr,
        opponentLogo: oppComp.logo,
        isHome,
        status: summary.state,
        provider: providerName
      }, currentPoint, openingPoint);

      return {
        ...record,
        allBooks: (summary.pickcenter || []).map((b) => ({ ...b, provider: normalizeProvider(b.provider) })),
        polymarket: matchingPoly || null
      };
    }

    return {
      gameId: `gsw_${summary.id}`,
      matchup,
      gameDate: summary.date || cand.date,
      opponent: oppComp.name,
      opponentAbbr: oppComp.abbr,
      opponentLogo: oppComp.logo,
      isHome,
      status: summary.state,
      provider: 'Lines Pending',
      opening: null,
      latest: null,
      points: [],
      allBooks: [],
      polymarket: null
    };
  }))).filter(Boolean);

  const storedFutures = persistedFutures.length > 0
    ? persistedFutures
    : (await safeListCollection('futuresHistory', 40)).filter((f) => String(f.marketId || f.id).startsWith('gsw_poly_')).slice(0, 14);

  return { games: trackedGames, futures: storedFutures, updatedAt: new Date().toISOString() };
}

const WARRIORS_CAP_2026_27 = {
  season: '2026-27',
  sourceNote: '2026-27 NBA Salary Cap & Golden State Warriors payroll commitments (Dec 2026)',
  thresholds: {
    salaryCap: 164961000,
    luxuryTax: 200422000,
    firstApron: 208100000,
    secondApron: 220350000,
    teamTotal2627: 206450000,
    teamTotal2728: 112500000,
    teamTotal2829: 42800000,
    teamTotal2930: 18500000,
    taxRoom: 200422000 - 206450000,
    firstApronRoom: 208100000 - 206450000,
    nonTaxMleAvailable: 5685000,
    biAnnualAvailable: 0
  },
  payroll: [
    { player: 'Stephen Curry', pos: 'PG', age: 38, s2627: 62587158, s2728: 0, s2829: 0, s2930: 0, s3031: 0, guaranteed: 62587158, status: 'Franchise Max', notes: 'Final year of supermax extension; franchise icon' },
    { player: 'Jimmy Butler III', pos: 'SF', age: 37, s2627: 56830000, s2728: 0, s2829: 0, s2930: 0, s3031: 0, guaranteed: 56830000, status: 'Veteran Max', notes: 'Two-way playoff closer; expiring max deal in 2027' },
    { player: 'Draymond Green', pos: 'PF', age: 36, s2627: 27678571, s2728: 0, s2829: 0, s2930: 0, s3031: 0, guaranteed: 27678571, status: 'Player Option', notes: 'Defensive anchor; player option year in 2026-27' },
    { player: 'Kristaps Porzingis', pos: 'C', age: 31, s2627: 22000000, s2728: 23500000, s2829: 0, s2930: 0, s3031: 0, guaranteed: 45500000, status: 'Stretch Big', notes: 'Floor-spacing rim protector' },
    { player: 'Moses Moody', pos: 'SG/SF', age: 24, s2627: 12500000, s2728: 13425926, s2829: 0, s2930: 0, s3031: 0, guaranteed: 25925926, status: 'Core Extension', notes: '3-and-D wing on team-friendly multi-year deal' },
    { player: 'Al Horford', pos: 'C/PF', age: 40, s2627: 5970000, s2728: 0, s2829: 0, s2930: 0, s3031: 0, guaranteed: 5970000, status: 'Veteran MLE', notes: 'Veteran stretch-five & locker-room leader' },
    { player: 'Brandin Podziemski', pos: 'SG/PG', age: 23, s2627: 5679459, s2728: 0, s2829: 0, s2930: 0, s3031: 0, guaranteed: 5679459, status: 'Rookie Scale', notes: '4th-year rookie scale; RFA eligible in summer 2027' },
    { player: "De'Anthony Melton", pos: 'G', age: 28, s2627: 5500000, s2728: 0, s2829: 0, s2930: 0, s3031: 0, guaranteed: 5500000, status: 'Veteran Deal', notes: 'Point-of-attack perimeter defender' },
    { player: 'Gary Payton II', pos: 'G/F', age: 34, s2627: 3800000, s2728: 0, s2829: 0, s2930: 0, s3031: 0, guaranteed: 3800000, status: 'Veteran Min+', notes: 'Defensive sparkplug & lob finisher' },
    { player: 'Georges Niang', pos: 'PF', age: 33, s2627: 3900000, s2728: 0, s2829: 0, s2930: 0, s3031: 0, guaranteed: 3900000, status: 'Rotation Vet', notes: 'Stretch-four depth' }
  ],
  draftPicks: [
    { year: 2027, firstRound: 'Own (Unencumbered)', firstCount: 1, secondRound: 'Own', secondCount: 1, tradeable: true, notes: 'Clean 2027 draft control for post-Curry retool or win-now deal' },
    { year: 2028, firstRound: 'Own (Unencumbered)', firstCount: 1, secondRound: 'Own', secondCount: 1, tradeable: true, notes: 'Full control of 2028 1st' },
    { year: 2029, firstRound: 'Own (Unencumbered)', firstCount: 1, secondRound: 'Own', secondCount: 1, tradeable: true, notes: 'High-value future first-round asset' },
    { year: 2030, firstRound: 'Own (Top-20 Protected to WAS)', firstCount: 1, secondRound: 'Own', secondCount: 1, tradeable: false, notes: 'Top-20 protected obligation from Jordan Poole trade' },
    { year: 2031, firstRound: 'Own (Unencumbered)', firstCount: 1, secondRound: 'Own', secondCount: 1, tradeable: true, notes: 'Prime trade chip for star hunting' },
    { year: 2032, firstRound: 'Own (Unencumbered)', firstCount: 1, secondRound: 'Own', secondCount: 1, tradeable: true, notes: 'Full control' }
  ],
  updatedAt: new Date().toISOString()
};

async function getOrSeedWarriorsCap() {
  const existing = await safeGetDoc('capAssets', 'warriors-2026-27');
  if (existing && Array.isArray(existing.payroll) && existing.payroll.length > 0) return existing;
  await safeSetDoc('capAssets', 'warriors-2026-27', WARRIORS_CAP_2026_27);
  return WARRIORS_CAP_2026_27;
}

// =========================================================================
// 2. SAN FRANCISCO 49ERS (NFL)
// =========================================================================
const NINERS_KEYWORDS = [
  '49ers', 'niners', 'san francisco', 'brock purdy', 'purdy', 'christian mccaffrey',
  'mccaffrey', 'george kittle', 'kittle', 'nick bosa', 'fred warner', 'trent williams',
  'deebo samuel', 'ricky pearsall', 'kyle shanahan', 'shanahan', 'john lynch', 'levi\'s stadium'
];

const NINERS_ROSTER_HIGHLIGHTS = [
  'Brock Purdy', 'Christian McCaffrey', 'George Kittle', 'Nick Bosa',
  'Fred Warner', 'Trent Williams', 'Ricky Pearsall', 'Deebo Samuel'
];

const NINERS_PODCAST_SHOWS = [
  { appleId: '1143358718', name: 'Locked On 49ers', hosts: 'Brian Peacock & Eric Crocker', type: 'team' },
  { appleId: '1153457233', name: '49ers Talk', hosts: 'Matt Maiocco & Jennifer Lee Chan', type: 'team' },
  // National NFL shows scanned for 49ers mentions & timestamps
  { appleId: '1528622068', name: 'The Athletic Football Show', hosts: 'Robert Mays & Derrik Klassen', type: 'national' },
  { appleId: '1761398472', name: 'Check the Mic', hosts: 'Steve Palazzolo & Sam Monson', type: 'national' },
  { appleId: '1043699613', name: 'The Bill Simmons Podcast', hosts: 'Bill Simmons', type: 'national' },
  { appleId: '1109282822', name: 'The Ringer NFL Show', hosts: 'Sheil Kapadia & Steven Ruiz', type: 'national' }
];

const NINERS_REPORTERS = [
  { name: 'Matt Barrows', outlet: 'The Athletic', role: '49ers Beat Writer', x: 'https://x.com/mattbarrows', bsky: 'https://bsky.app/search?q=matt+barrows+49ers' },
  { name: 'Matt Maiocco', outlet: 'NBC Sports Bay Area', role: '49ers Insider', x: 'https://x.com/MaioccoNBCS', bsky: 'https://bsky.app/search?q=matt+maiocco+49ers' },
  { name: 'David Lombardi', outlet: 'The SF Standard', role: '49ers Analyst', x: 'https://x.com/LombardiHimself', bsky: 'https://bsky.app/search?q=david+lombardi+49ers' },
  { name: 'Jennifer Lee Chan', outlet: 'NBC Sports Bay Area', role: '49ers Beat Reporter', x: 'https://x.com/jenniferleechan', bsky: 'https://bsky.app/search?q=jennifer+lee+chan+49ers' },
  { name: 'Nick Wagoner', outlet: 'ESPN', role: '49ers Beat Reporter', x: 'https://x.com/nwagoner', bsky: 'https://bsky.app/search?q=nick+wagoner+49ers' },
  { name: 'Tim Kawakami', outlet: 'The SF Standard', role: 'Bay Area Columnist', x: 'https://x.com/timkawakami', bsky: 'https://bsky.app/search?q=tim+kawakami+49ers' }
];

function classifyNinersVideo(title, channelName) {
  const t = `${title} ${channelName}`.toLowerCase();
  const matchedPlayers = NINERS_ROSTER_HIGHLIGHTS.filter((name) => {
    const parts = name.toLowerCase().split(' ');
    return t.includes(name.toLowerCase()) || (parts[1] && parts[1].length > 4 && t.includes(parts[1]));
  });
  let category = 'match';
  if (t.includes('podcast') || t.includes('postgame') || t.includes('film') || t.includes('breakdown') || t.includes('reaction') || t.includes('locked on') || t.includes('press conference')) {
    category = 'analysis';
  } else if (matchedPlayers.length > 0 && !t.includes('full game highlights') && !t.includes('game highlights')) {
    category = 'player';
  }
  return { category, matchedPlayers };
}

async function fetchNinersNews() {
  const sources = [
    (async () => {
      try {
        const res = await fetch(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/news?team=${NINERS_CFG.id}&limit=20`, {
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
      } catch { return []; }
    })(),
    fetchRssItems(
      'https://news.google.com/rss/search?q=%22San+Francisco+49ers%22+(site:nbcsportsbayarea.com+OR+site:sfchronicle.com+OR+site:mercurynews.com+OR+site:nytimes.com/athletic+OR+site:sfstandard.com)+when:14d&hl=en-US&gl=US&ceid=US:en',
      'Bay Area Beat',
      'beat'
    ),
    fetchRssItems('https://www.ninersnation.com/rss/index.xml', 'Niners Nation', 'beat'),
    fetchRssItems('https://www.profootballrumors.com/san-francisco-49ers/feed', 'Pro Football Rumors', 'rumor'),
    fetchRssItems(
      'https://news.google.com/rss/search?q=%2249ers%22+NFL+when:7d&hl=en-US&gl=US&ceid=US:en',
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
    const titleLower = item.title.toLowerCase();
    if (srcLower.includes('nbc sports bay area') || srcLower.includes('chronicle') || srcLower.includes('mercury') || srcLower.includes('athletic') || srcLower.includes('niners nation')) {
      tier = 'beat';
    } else if (srcLower.includes('rumor') || titleLower.includes('trade') || titleLower.includes('rumor')) {
      tier = 'rumor';
    }
    let cleanTitle = item.title;
    const dashIdx = cleanTitle.lastIndexOf(' - ');
    if (dashIdx > 25 && cleanTitle.length - dashIdx < 45) cleanTitle = cleanTitle.slice(0, dashIdx).trim();
    deduped.push({ ...item, title: cleanTitle, tier });
  }
  deduped.sort((a, b) => new Date(b.pubDate) - new Date(a.pubDate));
  return { articles: deduped.slice(0, 40), reporters: NINERS_REPORTERS, updatedAt: new Date().toISOString() };
}

async function fetchNinersVideos() {
  const tasks = [
    fetchYouTubeChannelFeed('UCDVYQ4Zhbm3S2dlz7P1GBDg', 'NFL', NINERS_KEYWORDS, classifyNinersVideo),
    fetchOfficialChannelRss('UCeIOarQkwmGhimim9cDUTng', 'San Francisco 49ers', { maxItems: 10, classifyFn: (t) => classifyNinersVideo(t) }),
    searchYouTubeLive('San Francisco 49ers full game highlights NFL', 12, classifyNinersVideo),
    searchYouTubeLive('Brock Purdy OR Christian McCaffrey OR George Kittle highlights 49ers', 10, classifyNinersVideo)
  ];
  const all = (await Promise.all(tasks)).flat();
  const seen = new Set();
  const deduped = [];
  for (const v of all) {
    if (!v.videoId || seen.has(v.videoId)) continue;
    const lower = `${v.title} ${v.channel}`.toLowerCase();
    if (!v.fromRss && !NINERS_KEYWORDS.some((k) => lower.includes(k))) continue;
    if (v.category !== 'analysis' && parseDurationMinutes(v.duration) >= 25) continue;
    seen.add(v.videoId);
    deduped.push(v);
  }
  return {
    videos: curateTeamVideos(deduped, { maxItems: 30 }),
    playerFilters: NINERS_ROSTER_HIGHLIGHTS,
    updatedAt: new Date().toISOString()
  };
}

async function fetchNinersPodcasts() {
  const shows = await resolveShows('niners', NINERS_PODCAST_SHOWS);
  const all = (await Promise.all(shows.map((s) => fetchSinglePodcast(s, NINERS_KEYWORDS, '49ers discussion segment')))).flat();
  const teamEpisodes = all.filter((e) => e.type === 'team').sort((a, b) => new Date(b.pubDate) - new Date(a.pubDate)).slice(0, 20);
  const nationalMentions = all.filter((e) => e.type === 'national').sort((a, b) => new Date(b.pubDate) - new Date(a.pubDate)).slice(0, 18);
  return {
    shows: shows.map((s) => ({ name: s.name, hosts: s.hosts, type: s.type, artwork: s.artwork, appleUrl: s.collectionViewUrl })),
    teamEpisodes,
    lionsEpisodes: teamEpisodes, // compatibility alias for shared NFL renderer
    nationalMentions,
    updatedAt: new Date().toISOString()
  };
}

async function fetchNinersSocials() {
  const [reddit, bluesky, pfr, googleTrade] = await Promise.all([
    fetchSubreddit('49ers'),
    fetchBluesky('San Francisco 49ers'),
    fetchRssItems('https://www.profootballrumors.com/san-francisco-49ers/feed', 'Pro Football Rumors', 'rumor'),
    fetchRssItems(
      'https://news.google.com/rss/search?q=%22San+Francisco+49ers%22+(trade+OR+rumor+OR+injury+OR+extension)+when:21d&hl=en-US&gl=US&ceid=US:en',
      'NFL Wire',
      'rumor'
    )
  ]);
  const seen = new Set();
  const tradeRumors = [];
  for (const item of [...pfr, ...googleTrade]) {
    const k = item.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 48);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    tradeRumors.push(item);
  }
  tradeRumors.sort((a, b) => new Date(b.pubDate) - new Date(a.pubDate));
  return {
    reddit,
    bluesky,
    tradeRumors: tradeRumors.slice(0, 20),
    beatDirectory: NINERS_REPORTERS,
    updatedAt: new Date().toISOString()
  };
}

async function collectAndGetNinersMarkets(scheduleData, scoreboardData) {
  const candidateGames = [];
  const liveOrToday = scoreboardData?.teamGame || scoreboardData?.lionsGame;
  if (liveOrToday) {
    candidateGames.push({ id: liveOrToday.id, date: liveOrToday.date, state: liveOrToday.state });
  }
  for (const g of (scheduleData?.upcomingGames || []).slice(0, 4)) {
    if (!candidateGames.some((c) => String(c.id) === String(g.id))) {
      candidateGames.push({ id: g.id, date: g.date, state: g.state });
    }
  }
  if (scheduleData?.lastGame && !candidateGames.some((c) => String(c.id) === String(scheduleData.lastGame.id))) {
    candidateGames.push({ id: scheduleData.lastGame.id, date: scheduleData.lastGame.date, state: 'post' });
  }

  const [polyMarkets, summaries] = await Promise.all([
    fetchPolymarketForTeam({
      tagSlug: 'nfl',
      prefix: 'sf_poly_',
      matchTerms: ['49ers', 'san francisco', 'brock purdy', 'christian mccaffrey', 'kyle shanahan'],
      outcomeTerms: ['49ers', 'san francisco'],
      sportPath: 'nfl'
    }),
    Promise.all(candidateGames.slice(0, 4).map((g) => fetchLionsGameSummary(g.id).catch(() => null)))
  ]);

  const persistedFutures = await Promise.all(polyMarkets.map((pm) => recordFuturesPoint(pm)));

  const trackedGames = (await Promise.all(summaries.map(async (summary, i) => {
    const cand = candidateGames[i];
    if (!summary) return null;
    const teamComp = summary.competitors.find((c) => String(c.id) === NINERS_CFG.id || c.abbr === NINERS_CFG.abbr);
    const oppComp = summary.competitors.find((c) => c !== teamComp);
    if (!teamComp || !oppComp) return null;

    const isHome = teamComp.homeAway === 'home';
    const matchup = isHome ? `${oppComp.abbr} @ SF` : `SF @ ${oppComp.abbr}`;
    const primaryBook = summary.pickcenter?.[0] || null;

    if (primaryBook) {
      const providerName = normalizeProvider(primaryBook.provider);
      let teamSpread = null;
      if (primaryBook.spread !== null && primaryBook.spread !== undefined) {
        const raw = Number(primaryBook.spread);
        if (Number.isFinite(raw)) teamSpread = isHome ? raw : -raw;
      }
      const teamMl = parseMlNum(isHome ? primaryBook.homeMl : primaryBook.awayMl);
      const oppMl = parseMlNum(isHome ? primaryBook.awayMl : primaryBook.homeMl);
      const teamWinProb = americanToImpliedProb(teamMl) ?? (isHome ? primaryBook.homeWinPct : primaryBook.awayWinPct) ?? null;

      const matchingPoly = persistedFutures.find((f) =>
        f.category === 'game' &&
        (f.title.toLowerCase().includes(oppComp.name.toLowerCase().split(' ').pop()) ||
         f.title.toLowerCase().includes(oppComp.abbr.toLowerCase()))
      );

      let openSpread = parseSpreadNum(primaryBook.openSpread);
      if (openSpread !== null && !isHome) openSpread = -openSpread;
      const openTotal = parseSpreadNum(primaryBook.openTotal);
      const openTeamMl = parseMlNum(isHome ? primaryBook.openHomeMl : primaryBook.openAwayMl);
      const openOppMl = parseMlNum(isHome ? primaryBook.openAwayMl : primaryBook.openHomeMl);

      const openingPoint = (openSpread !== null || openTotal !== null || openTeamMl !== null) ? {
        spread: openSpread ?? teamSpread,
        total: openTotal ?? primaryBook.overUnder,
        detMl: openTeamMl ?? teamMl,
        oppMl: openOppMl ?? oppMl,
        detWinProb: americanToImpliedProb(openTeamMl) ?? teamWinProb,
        source: `${providerName} (Open)`
      } : null;

      const currentPoint = {
        label: summary.state === 'in' ? 'Live' : (summary.state === 'post' ? 'Close' : 'Current'),
        spread: teamSpread,
        total: primaryBook.overUnder ?? null,
        detMl: teamMl,
        oppMl,
        detWinProb: teamWinProb !== null ? Number(Number(teamWinProb).toFixed(1)) : null,
        polyWinProb: matchingPoly ? matchingPoly.latestProb : null,
        source: providerName
      };

      const record = await recordOddsPoint({
        gameId: `sf_${summary.id}`,
        matchup,
        gameDate: summary.date || cand.date,
        opponent: oppComp.name,
        opponentAbbr: oppComp.abbr,
        opponentLogo: oppComp.logo,
        isHome,
        status: summary.state,
        provider: providerName
      }, currentPoint, openingPoint);

      return {
        ...record,
        allBooks: (summary.pickcenter || []).map((b) => ({ ...b, provider: normalizeProvider(b.provider) })),
        polymarket: matchingPoly || null
      };
    }

    return {
      gameId: `sf_${summary.id}`,
      matchup,
      gameDate: summary.date || cand.date,
      opponent: oppComp.name,
      opponentAbbr: oppComp.abbr,
      opponentLogo: oppComp.logo,
      isHome,
      status: summary.state,
      provider: 'Lines Pending',
      opening: null,
      latest: null,
      points: [],
      allBooks: [],
      polymarket: null
    };
  }))).filter(Boolean);

  const storedFutures = persistedFutures.length > 0
    ? persistedFutures
    : (await safeListCollection('futuresHistory', 40)).filter((f) => String(f.marketId || f.id).startsWith('sf_poly_')).slice(0, 14);

  return { games: trackedGames, futures: storedFutures, updatedAt: new Date().toISOString() };
}

const NINERS_CAP_ASSETS_2026 = {
  season: '2026',
  sourceNote: '2026 NFL Salary Cap ($301.2M) & San Francisco 49ers cap commitments (Dec 2026)',
  thresholds: {
    nflSalaryCap: 301200000,
    adjustedCap: 318500000,
    activeCommitted: 294800000,
    deadMoney: 26400000,
    capSpace2026: 23700000,
    projectedSpace2027: 34200000,
    projectedSpace2028: 88500000,
    capSpaceRank: '#8 of 32'
  },
  payroll: [
    { player: 'Brock Purdy', pos: 'QB', age: 27, cap2026: 31800000, cap2027: 46500000, cap2028: 54200000, restructureSave: 14500000, status: 'Franchise Core', notes: 'Franchise QB extension locked long-term' },
    { player: 'Nick Bosa', pos: 'DE', age: 29, cap2026: 29400000, cap2027: 38200000, cap2028: 39500000, restructureSave: 12800000, status: 'Franchise Core', notes: 'All-Pro edge rusher; primary restructure lever' },
    { player: 'Trent Williams', pos: 'OT', age: 38, cap2026: 27100000, cap2027: 28900000, cap2028: 0, restructureSave: 9200000, status: 'Hall-of-Fame Anchor', notes: 'Elite blindside protector' },
    { player: 'Fred Warner', pos: 'LB', age: 30, cap2026: 24600000, cap2027: 26800000, cap2028: 27400000, restructureSave: 8900000, status: 'Franchise Core', notes: 'All-Pro defensive captain' },
    { player: 'George Kittle', pos: 'TE', age: 33, cap2026: 19800000, cap2027: 21500000, cap2028: 0, restructureSave: 6400000, status: 'Core Extension', notes: 'All-Pro tight end & run-game force' },
    { player: 'Christian McCaffrey', pos: 'RB', age: 30, cap2026: 18400000, cap2027: 19900000, cap2028: 0, restructureSave: 5800000, status: 'Franchise Core', notes: 'Dual-threat offensive engine' },
    { player: 'Deommodore Lenoir', pos: 'CB', age: 27, cap2026: 14200000, cap2027: 17800000, cap2028: 19400000, restructureSave: 4500000, status: 'Core Extension', notes: 'Versatile CB1 locked in on 5yr extension' },
    { player: 'Ricky Pearsall', pos: 'WR', age: 26, cap2026: 3950000, cap2027: 4650000, cap2028: 0, restructureSave: 0, status: 'Rookie Scale', notes: '2024 1st-round WR under rookie control + 5th-yr option' },
    { player: 'Mykel Williams', pos: 'DE', age: 22, cap2026: 4450000, cap2027: 5150000, cap2028: 5850000, restructureSave: 0, status: 'Rookie Scale', notes: '2025 1st-round edge rusher opposite Bosa' },
    { player: 'Dominick Puni', pos: 'G', age: 26, cap2026: 1650000, cap2027: 1850000, cap2028: 0, restructureSave: 0, status: 'Rookie Value', notes: 'Starting right guard on Day-2 rookie deal' }
  ],
  draftPicks: [
    { year: 2027, round1: 'Own (Projected Late 1st)', round2: 'Own', round3: 'Own + Comp Pick Watch', day3: 'Own 4th, 5th, 6th, 7th', notes: 'Full intact Day 1 & Day 2 capital for John Lynch' },
    { year: 2028, round1: 'Own', round2: 'Own', round3: 'Own', day3: 'Full slate of Day 3 picks', notes: 'Clean future draft sheet to reload around Purdy' }
  ],
  updatedAt: new Date().toISOString()
};

async function getOrSeedNinersCap() {
  const existing = await safeGetDoc('capAssets', 'niners-2026');
  if (existing && Array.isArray(existing.payroll) && existing.payroll.length > 0) return existing;
  await safeSetDoc('capAssets', 'niners-2026', NINERS_CAP_ASSETS_2026);
  return NINERS_CAP_ASSETS_2026;
}

module.exports = {
  WARRIORS_CFG,
  NINERS_CFG,
  collectAndGetWarriorsMarkets,
  fetchWarriorsNews,
  fetchWarriorsVideos,
  fetchWarriorsPodcasts,
  fetchWarriorsSocials,
  getOrSeedWarriorsCap,
  collectAndGetNinersMarkets,
  fetchNinersNews,
  fetchNinersVideos,
  fetchNinersPodcasts,
  fetchNinersSocials,
  getOrSeedNinersCap
};
