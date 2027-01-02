// Shared HTTP, XML/RSS, Date, Odds, and YouTube Search utilities for all SportsHub backend modules.

const { XMLParser } = require('fast-xml-parser');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  trimValues: true,
  processEntities: { enabled: true, maxTotalExpansions: 50000, maxEntityCount: 50000 }
});

let googleRssCooldownUntil = 0;
const GOOGLE_RSS_COOLDOWN_MS = 3 * 60 * 1000;

async function fetchText(url, timeoutMs = 8000, extraHeaders = {}) {
  const isGoogleRss = typeof url === 'string' && url.includes('news.google.com/rss');
  if (isGoogleRss && Date.now() < googleRssCooldownUntil) {
    throw new Error('Google News RSS cooling down after rate limit');
  }
  const effectiveTimeout = isGoogleRss ? Math.min(timeoutMs, 2800) : timeoutMs;
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': UA, Accept: '*/*', ...extraHeaders },
      signal: AbortSignal.timeout(effectiveTimeout)
    });
    if (!res.ok) {
      if (isGoogleRss && (res.status === 429 || res.status === 503)) {
        googleRssCooldownUntil = Date.now() + GOOGLE_RSS_COOLDOWN_MS;
      }
      throw new Error(`HTTP ${res.status} for ${url}`);
    }
    return res.text();
  } catch (err) {
    if (isGoogleRss && (err?.name === 'TimeoutError' || /timeout|aborted/i.test(String(err?.message || '')))) {
      googleRssCooldownUntil = Date.now() + GOOGLE_RSS_COOLDOWN_MS;
    }
    throw err;
  }
}

async function fetchJson(url, timeoutMs = 8000, extraHeaders = {}) {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: 'application/json', ...extraHeaders },
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

function asArray(val) {
  return !val ? [] : (Array.isArray(val) ? val : [val]);
}

function textVal(node) {
  if (node == null) return '';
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
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function parseDateSafe(d) {
  if (!d) return new Date().toISOString();
  const ts = Date.parse(d);
  return Number.isNaN(ts) ? new Date().toISOString() : new Date(ts).toISOString();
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

function tsToSec(ts) {
  const p = String(ts || '').split(':').map(Number);
  if (p.some((n) => !Number.isFinite(n))) return 0;
  return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : (p.length === 2 ? p[0] * 60 + p[1] : 0);
}

function americanToImpliedProb(ml) {
  const n = Number(ml);
  if (!Number.isFinite(n) || n === 0) return null;
  const prob = n < 0 ? (-n) / (-n + 100) : 100 / (n + 100);
  return Number((prob * 100).toFixed(1));
}

/**
 * Shared YouTube search scraper (parses ytInitialData from "This week" results).
 */
async function searchYouTubeRaw(query, maxItems = 12, timeoutMs = 8000) {
  try {
    const html = await fetchText(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&sp=EgIIBA%253D%253D`,
      timeoutMs
    );
    const marker = 'var ytInitialData = ';
    const idx = html.indexOf(marker);
    if (idx < 0) return [];
    const sub = html.slice(idx + marker.length);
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
        const duration = vr.lengthText?.simpleText || '';
        const publishedLabel = vr.publishedTimeText?.simpleText || '';
        out.push({
          videoId: vr.videoId,
          title,
          channel,
          publishedLabel,
          publishedAt: estimateDateFromRelative(publishedLabel),
          duration,
          views: vr.shortViewCountText?.simpleText || '',
          thumbnail: `https://i.ytimg.com/vi/${vr.videoId}/hqdefault.jpg`,
          url: `https://www.youtube.com/watch?v=${vr.videoId}`
        });
        if (out.length >= maxItems) break;
      }
      if (out.length >= maxItems) break;
    }
    return out;
  } catch {
    return [];
  }
}

module.exports = {
  UA,
  xmlParser,
  fetchText,
  fetchJson,
  asArray,
  textVal,
  stripHtml,
  parseDateSafe,
  estimateDateFromRelative,
  parseDurationMinutes,
  formatDuration,
  tsToSec,
  timestampToSeconds: tsToSec,
  americanToImpliedProb,
  searchYouTubeRaw
};
