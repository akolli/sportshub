// First-Party Lightweight Privacy-Friendly Analytics (Firestore-backed, Owner-Only Dashboard)
// Tracks anonymous localStorage device IDs (zero PII, zero login required for visitors)
// and restricts all read/admin endpoints to verified Google Sign-In owner accounts.

const fs = require('fs');
const path = require('path');
const admin = require('firebase-admin');
const { FieldValue } = require('firebase-admin/firestore');
const { initFirestore } = require('./firestore');

const DEFAULT_TEAM_SET = new Set(['pistons', 'warriors', 'lions', 'niners', 'manutd', 'india', 'srh']);
const ALLOWED_EVENTS = new Set(['session', 'view', 'teams_save', 'watch_click', 'region_switch', 'tv_provider_switch', 'podcast_play']);
const OWNER_EMAILS = new Set(
  String(process.env.ANALYTICS_OWNER_EMAILS || 'aasheesh.kolli@gmail.com')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
);

const memVisitors = new Map();
const memDaily = new Map();
const rateBuckets = new Map();

function cleanStr(val, maxLen = 40) {
  return String(val || '').replace(/[^\w\s.\-/:+]/g, '').trim().slice(0, maxLen);
}

function cleanKey(val, maxLen = 36) {
  return String(val || '').toLowerCase().replace(/[^a-z0-9_-]/g, '_').replace(/^_+|_+$/g, '').slice(0, maxLen);
}

function utcDayKey(ts = Date.now()) {
  return new Date(ts).toISOString().slice(0, 10);
}

function allowRate(visitorId) {
  const now = Date.now();
  const bucket = rateBuckets.get(visitorId) || { count: 0, resetAt: now + 60000 };
  if (now > bucket.resetAt) {
    bucket.count = 0;
    bucket.resetAt = now + 60000;
  }
  bucket.count += 1;
  rateBuckets.set(visitorId, bucket);
  if (rateBuckets.size > 2000) {
    for (const [k, v] of rateBuckets.entries()) {
      if (now > v.resetAt) rateBuckets.delete(k);
    }
  }
  return bucket.count <= 45;
}

function getPublicAuthConfig() {
  const cfgPath = path.join(__dirname, '..', 'firebase-applet-config.json');
  const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  return {
    apiKey: cfg.apiKey,
    authDomain: cfg.authDomain,
    projectId: cfg.projectId,
    appId: cfg.appId
  };
}

async function verifyOwnerRequest(req) {
  initFirestore();
  const authHeader = String(req.headers.authorization || '');
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    const err = new Error('Missing Firebase ID token.');
    err.statusCode = 401;
    throw err;
  }
  let decoded;
  try {
    decoded = await admin.auth().verifyIdToken(token);
  } catch (e) {
    const err = new Error('Invalid or expired sign-in token.');
    err.statusCode = 401;
    throw err;
  }
  const email = String(decoded.email || '').toLowerCase();
  if (!decoded.email_verified || !OWNER_EMAILS.has(email)) {
    const err = new Error(`Access restricted to SportsHub owner account (${email || 'unknown'} is not authorized).`);
    err.statusCode = 403;
    throw err;
  }
  return decoded;
}

async function recordAnalyticsEvent(rawBody = {}) {
  const visitorId = String(rawBody.visitorId || '').trim();
  if (!/^[a-zA-Z0-9_-]{8,48}$/.test(visitorId)) {
    return { accepted: false, reason: 'invalid_visitor' };
  }
  const type = String(rawBody.type || '').trim();
  if (!ALLOWED_EVENTS.has(type)) {
    return { accepted: false, reason: 'invalid_type' };
  }
  if (!allowRate(visitorId)) {
    return { accepted: false, reason: 'rate_limited' };
  }

  const nowIso = new Date().toISOString();
  const day = utcDayKey();
  const team = cleanKey(rawBody.team, 32);
  const tab = cleanKey(rawBody.tab, 24);
  const region = ['US', 'CA', 'IN'].includes(rawBody.region) ? rawBody.region : '';
  const device = ['mobile', 'foldable', 'tablet', 'desktop'].includes(rawBody.device) ? rawBody.device : '';
  const isPwa = typeof rawBody.isPwa === 'boolean' ? rawBody.isPwa : null;
  const tz = cleanStr(rawBody.tz, 48);
  const appLabel = cleanStr(rawBody.appLabel, 32);
  const teams = Array.isArray(rawBody.teams)
    ? rawBody.teams.map((t) => cleanKey(t, 32)).filter(Boolean).slice(0, 12)
    : null;

  // Update in-memory shadow copy
  const mv = memVisitors.get(visitorId) || {
    visitorId,
    firstSeen: nowIso,
    lastSeen: nowIso,
    visits: 0,
    pageViews: 0,
    watchClicks: 0,
    podcastPlays: 0,
    device: device || 'unknown',
    isPwa: Boolean(isPwa),
    region: region || 'US',
    tz: tz || '',
    teams: teams || [],
    topTeams: {},
    topTabs: {},
    topApps: {},
    activeDays: [],
    alias: '',
    ignored: false
  };
  mv.lastSeen = nowIso;
  if (device) mv.device = device;
  if (isPwa !== null) mv.isPwa = isPwa;
  if (region) mv.region = region;
  if (tz) mv.tz = tz;
  if (teams && teams.length) mv.teams = teams;
  if (!mv.activeDays.includes(day)) mv.activeDays = [...mv.activeDays, day].slice(-60);
  if (type === 'session') mv.visits += 1;
  if (type === 'view') {
    mv.pageViews += 1;
    if (team) mv.topTeams[team] = (mv.topTeams[team] || 0) + 1;
    if (tab) mv.topTabs[tab] = (mv.topTabs[tab] || 0) + 1;
  }
  if (type === 'watch_click') {
    mv.watchClicks += 1;
    const ak = cleanKey(appLabel, 28);
    if (ak) mv.topApps[ak] = (mv.topApps[ak] || 0) + 1;
  }
  if (type === 'podcast_play') mv.podcastPlays += 1;
  memVisitors.set(visitorId, mv);

  // Persist to Firestore via Admin SDK
  const db = initFirestore();
  if (db) {
    try {
      const vRef = db.collection('analyticsVisitors').doc(visitorId);
      const vPatch = {
        visitorId,
        lastSeen: nowIso,
        activeDays: FieldValue.arrayUnion(day),
        updatedAt: nowIso
      };
      if (device) vPatch.device = device;
      if (isPwa !== null) vPatch.isPwa = isPwa;
      if (region) vPatch.region = region;
      if (tz) vPatch.tz = tz;
      if (teams && teams.length) vPatch.teams = teams;
      if (type === 'session') vPatch.visits = FieldValue.increment(1);
      if (type === 'view') {
        vPatch.pageViews = FieldValue.increment(1);
        if (team) vPatch[`topTeams.${team}`] = FieldValue.increment(1);
        if (tab) vPatch[`topTabs.${tab}`] = FieldValue.increment(1);
      }
      if (type === 'watch_click') {
        vPatch.watchClicks = FieldValue.increment(1);
        const ak = cleanKey(appLabel, 28);
        if (ak) vPatch[`topApps.${ak}`] = FieldValue.increment(1);
      }
      if (type === 'podcast_play') {
        vPatch.podcastPlays = FieldValue.increment(1);
      }

      const dRef = db.collection('analyticsDaily').doc(day);
      const dPatch = {
        date: day,
        updatedAt: nowIso,
        uniqueVisitors: FieldValue.arrayUnion(visitorId)
      };
      if (type === 'session') {
        dPatch.visits = FieldValue.increment(1);
        if (region) dPatch[`regions.${region}`] = FieldValue.increment(1);
      }
      if (type === 'view') {
        dPatch.pageViews = FieldValue.increment(1);
        if (team) dPatch[`teams.${team}`] = FieldValue.increment(1);
        if (tab) dPatch[`tabs.${tab}`] = FieldValue.increment(1);
      }
      if (type === 'watch_click') {
        dPatch.watchClicks = FieldValue.increment(1);
        const ak = cleanKey(appLabel, 28);
        if (ak) dPatch[`apps.${ak}`] = FieldValue.increment(1);
      }
      if (type === 'podcast_play') {
        dPatch.podcastPlays = FieldValue.increment(1);
      }

      // Ensure firstSeen is set once using transaction-free set+merge + create check only on session
      if (type === 'session') {
        const snap = await vRef.get();
        if (!snap.exists) {
          vPatch.firstSeen = nowIso;
          vPatch.alias = '';
          vPatch.ignored = false;
        }
      }
      await Promise.all([
        vRef.set(vPatch, { merge: true }),
        dRef.set(dPatch, { merge: true })
      ]);
    } catch (err) {
      console.warn('[Analytics] Firestore write warning:', err.message);
    }
  }

  // Update in-memory daily fallback too
  const md = memDaily.get(day) || { date: day, visits: 0, pageViews: 0, watchClicks: 0, podcastPlays: 0, uniqueVisitors: [], regions: {}, teams: {}, tabs: {}, apps: {} };
  if (!md.uniqueVisitors.includes(visitorId)) md.uniqueVisitors.push(visitorId);
  if (type === 'session') {
    md.visits += 1;
    if (region) md.regions[region] = (md.regions[region] || 0) + 1;
  }
  if (type === 'view') {
    md.pageViews += 1;
    if (team) md.teams[team] = (md.teams[team] || 0) + 1;
    if (tab) md.tabs[tab] = (md.tabs[tab] || 0) + 1;
  }
  if (type === 'watch_click') {
    md.watchClicks += 1;
    const ak = cleanKey(appLabel, 28);
    if (ak) md.apps[ak] = (md.apps[ak] || 0) + 1;
  }
  if (type === 'podcast_play') md.podcastPlays += 1;
  memDaily.set(day, md);

  return { accepted: true };
}

async function updateVisitorMeta(visitorId, { alias, ignored }) {
  if (!/^[a-zA-Z0-9_-]{8,48}$/.test(String(visitorId || ''))) {
    const err = new Error('Invalid visitor ID');
    err.statusCode = 400;
    throw err;
  }
  const patch = { updatedAt: new Date().toISOString() };
  if (typeof alias === 'string') patch.alias = cleanStr(alias, 40);
  if (typeof ignored === 'boolean') patch.ignored = ignored;

  const existing = memVisitors.get(visitorId);
  if (existing) Object.assign(existing, patch);

  const db = initFirestore();
  if (db) {
    await db.collection('analyticsVisitors').doc(visitorId).set(patch, { merge: true });
  }
  return { ok: true, visitorId, ...patch };
}

function sumMap(target, src) {
  if (!src || typeof src !== 'object') return;
  for (const [k, v] of Object.entries(src)) {
    const n = Number(v || 0);
    if (n > 0) target[k] = (target[k] || 0) + n;
  }
}

function topEntries(mapObj, limit = 12) {
  return Object.entries(mapObj || {})
    .map(([key, count]) => ({ key, count: Number(count || 0) }))
    .filter((x) => x.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}

async function getAnalyticsSummary(daysParam = 14, excludeIgnored = false) {
  const days = Math.max(7, Math.min(30, Number(daysParam) || 14));
  const db = initFirestore();
  let visitors = [];
  let dailyDocs = [];

  if (db) {
    try {
      const [vSnap, dSnap] = await Promise.all([
        db.collection('analyticsVisitors').orderBy('lastSeen', 'desc').limit(250).get(),
        db.collection('analyticsDaily').orderBy('date', 'desc').limit(days).get()
      ]);
      vSnap.forEach((doc) => visitors.push({ id: doc.id, ...doc.data() }));
      dSnap.forEach((doc) => dailyDocs.push({ id: doc.id, ...doc.data() }));
    } catch (err) {
      console.warn('[Analytics] Firestore summary read warning:', err.message);
    }
  }
  if (!visitors.length && memVisitors.size) {
    visitors = Array.from(memVisitors.values()).sort((a, b) => String(b.lastSeen || '').localeCompare(String(a.lastSeen || '')));
  }
  if (!dailyDocs.length && memDaily.size) {
    dailyDocs = Array.from(memDaily.values()).sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))).slice(0, days);
  }

  const ignoredSet = new Set(visitors.filter((v) => v.ignored).map((v) => v.visitorId || v.id));
  const filteredVisitors = excludeIgnored ? visitors.filter((v) => !v.ignored) : visitors;

  const today = utcDayKey();
  const cutoff7 = utcDayKey(Date.now() - 6 * 86400 * 1000);
  const cutoff30 = utcDayKey(Date.now() - 29 * 86400 * 1000);

  let activeToday = 0;
  let active7d = 0;
  let active30d = 0;
  let returningUsers = 0;
  let pwaUsers = 0;
  let totalVisits = 0;
  let totalPageViews = 0;
  let totalWatchClicks = 0;
  let totalPodcastPlays = 0;
  const regions = { US: 0, CA: 0, IN: 0 };
  const devices = {};
  const pickedTeams = {};
  const customTeamsPicked = {};
  const viewedTeams = {};
  const viewedTabs = {};
  const clickedApps = {};

  for (const v of filteredVisitors) {
    const activeDays = Array.isArray(v.activeDays) ? v.activeDays : [];
    const lastDay = String(v.lastSeen || '').slice(0, 10);
    if (activeDays.includes(today) || lastDay === today) activeToday++;
    if (activeDays.some((d) => d >= cutoff7) || lastDay >= cutoff7) active7d++;
    if (activeDays.some((d) => d >= cutoff30) || lastDay >= cutoff30) active30d++;
    if (activeDays.length >= 2 || Number(v.visits || 0) >= 2) returningUsers++;
    if (v.isPwa) pwaUsers++;

    totalVisits += Number(v.visits || 0);
    totalPageViews += Number(v.pageViews || 0);
    totalWatchClicks += Number(v.watchClicks || 0);
    totalPodcastPlays += Number(v.podcastPlays || 0);

    const reg = ['IN', 'CA', 'US'].includes(v.region) ? v.region : 'US';
    regions[reg] = (regions[reg] || 0) + 1;

    const dev = v.device || 'unknown';
    devices[dev] = (devices[dev] || 0) + 1;

    for (const tk of (Array.isArray(v.teams) ? v.teams : [])) {
      pickedTeams[tk] = (pickedTeams[tk] || 0) + 1;
      if (!DEFAULT_TEAM_SET.has(tk)) {
        customTeamsPicked[tk] = (customTeamsPicked[tk] || 0) + 1;
      }
    }
    sumMap(viewedTeams, v.topTeams);
    sumMap(viewedTabs, v.topTabs);
    sumMap(clickedApps, v.topApps);
  }

  // Build continuous daily series for the last N days
  const byDay = new Map(dailyDocs.map((d) => [d.date || d.id, d]));
  const dailySeries = [];
  for (let i = days - 1; i >= 0; i--) {
    const dKey = utcDayKey(Date.now() - i * 86400 * 1000);
    const doc = byDay.get(dKey) || {};
    const uniq = Array.isArray(doc.uniqueVisitors)
      ? doc.uniqueVisitors.filter((id) => !(excludeIgnored && ignoredSet.has(id))).length
      : 0;
    dailySeries.push({
      date: dKey,
      uniqueVisitors: uniq,
      visits: Number(doc.visits || 0),
      pageViews: Number(doc.pageViews || 0),
      watchClicks: Number(doc.watchClicks || 0)
    });
  }

  // Generate actionable insights
  const insights = [];
  const totalPeople = filteredVisitors.length;
  const topCustom = topEntries(customTeamsPicked, 5);
  if (topCustom.length) {
    insights.push({
      kind: 'opportunity',
      title: 'Custom teams your friends added',
      detail: `Users customized beyond defaults with: ${topCustom.map((x) => `${x.key} (${x.count})`).join(', ')}. Consider curating richer beat feeds or defaults if any keep growing.`
    });
  }
  if (totalPeople > 0) {
    const pwaPct = Math.round((pwaUsers / totalPeople) * 100);
    if (pwaPct < 50) {
      insights.push({
        kind: 'tip',
        title: `Home Screen app adoption is ${pwaPct}% (${pwaUsers}/${totalPeople})`,
        detail: 'Most visitors are still opening SportsHub in a mobile browser tab. Share the 2-step "Add to Home Screen" tip so it feels like a native app.'
      });
    } else {
      insights.push({
        kind: 'good',
        title: `Strong Home Screen adoption: ${pwaPct}% (${pwaUsers}/${totalPeople})`,
        detail: 'Half or more of your tracked visitors are launching SportsHub as an installed PWA.'
      });
    }
  }
  if (regions.IN > 0) {
    const inPct = Math.round((regions.IN / Math.max(1, totalPeople)) * 100);
    insights.push({
      kind: 'info',
      title: `India Watch Links active for ${regions.IN} ${regions.IN === 1 ? 'person' : 'people'} (${inPct}%)`,
      detail: 'Keep verifying JioHotstar, SonyLIV, FanCode, and DAZN links when major cricket or EPL windows shift.'
    });
  }
  if (regions.CA > 0) {
    const caPct = Math.round((regions.CA / Math.max(1, totalPeople)) * 100);
    insights.push({
      kind: 'info',
      title: `Canada Watch Links active for ${regions.CA} ${regions.CA === 1 ? 'person' : 'people'} (${caPct}%)`,
      detail: 'Fubo, DAZN, TSN+, Sportsnet+, and Willow TV Canada links are serving your Canadian friends.'
    });
  }
  const tabsList = topEntries(viewedTabs, 8);
  if (tabsList.length >= 2) {
    const topTab = tabsList[0];
    const quietTab = tabsList[tabsList.length - 1];
    insights.push({
      kind: 'info',
      title: `Most visited tab: "${topTab.key}" (${topTab.count} views)`,
      detail: `Lowest engagement tab so far: "${quietTab.key}" (${quietTab.count} views). Focus polish where people spend time.`
    });
  }
  if (!insights.length) {
    insights.push({
      kind: 'info',
      title: 'Waiting for first tracked sessions',
      detail: 'Open https://ak-sportshub.cloud.run on your phone or share with a friend — stats appear here immediately in real time.'
    });
  }

  return {
    generatedAt: new Date().toISOString(),
    days,
    excludeIgnored,
    kpis: {
      totalPeople,
      ignoredDevices: ignoredSet.size,
      activeToday,
      active7d,
      active30d,
      returningUsers,
      returningPct: totalPeople ? Math.round((returningUsers / totalPeople) * 100) : 0,
      pwaUsers,
      pwaPct: totalPeople ? Math.round((pwaUsers / totalPeople) * 100) : 0,
      totalVisits,
      totalPageViews,
      totalWatchClicks,
      totalPodcastPlays
    },
    regions,
    devices: topEntries(devices, 8),
    dailySeries,
    topPickedTeams: topEntries(pickedTeams, 16),
    topCustomTeams: topCustom,
    topViewedTeams: topEntries(viewedTeams, 12),
    topTabs: tabsList,
    topWatchApps: topEntries(clickedApps, 10),
    insights,
    visitors: visitors.slice(0, 100).map((v) => ({
      visitorId: v.visitorId || v.id,
      alias: v.alias || '',
      ignored: Boolean(v.ignored),
      firstSeen: v.firstSeen || '',
      lastSeen: v.lastSeen || '',
      visits: Number(v.visits || 0),
      pageViews: Number(v.pageViews || 0),
      watchClicks: Number(v.watchClicks || 0),
      podcastPlays: Number(v.podcastPlays || 0),
      activeDaysCount: Array.isArray(v.activeDays) ? v.activeDays.length : 0,
      device: v.device || 'unknown',
      isPwa: Boolean(v.isPwa),
      region: v.region || 'US',
      tz: v.tz || '',
      teams: Array.isArray(v.teams) ? v.teams : [],
      topTeams: topEntries(v.topTeams, 4),
      topTabs: topEntries(v.topTabs, 4)
    }))
  };
}

module.exports = {
  getPublicAuthConfig,
  verifyOwnerRequest,
  recordAnalyticsEvent,
  updateVisitorMeta,
  getAnalyticsSummary
};
