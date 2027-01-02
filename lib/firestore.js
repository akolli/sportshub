const fs = require('fs');
const path = require('path');
const admin = require('firebase-admin');
const { getFirestore } = require('firebase-admin/firestore');
const { CAP_ASSETS_2026_27 } = require('./capData');
const { LIONS_CAP_ASSETS_2026 } = require('./lionsCapData');

let db = null;
let firestoreReady = false;
const memoryFallback = {
  oddsHistory: new Map(),
  futuresHistory: new Map(),
  feedSnapshots: new Map(),
  capAssets: new Map()
};

function initFirestore() {
  if (db) return db;
  try {
    const configPath = path.join(__dirname, '..', 'firebase-applet-config.json');
    const cfg = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    if (!admin.apps.length) {
      admin.initializeApp({ projectId: cfg.projectId });
    }
    db = getFirestore(admin.app(), cfg.firestoreDatabaseId);
    db.settings({ ignoreUndefinedProperties: true });
    firestoreReady = true;
    console.log(`[Firestore] Initialized database "${cfg.firestoreDatabaseId}" in project "${cfg.projectId}"`);
  } catch (err) {
    console.warn('[Firestore] Init warning (falling back to memory until Cloud Run ADC available):', err.message);
    firestoreReady = false;
  }
  return db;
}

async function safeGetDoc(collectionName, docId) {
  initFirestore();
  if (db && firestoreReady) {
    try {
      const snap = await db.collection(collectionName).doc(String(docId)).get();
      if (snap.exists) {
        const data = snap.data();
        memoryFallback[collectionName]?.set(String(docId), data);
        return data;
      }
    } catch (err) {
      console.warn(`[Firestore] Read ${collectionName}/${docId} failed, using memory cache:`, err.message);
    }
  }
  return memoryFallback[collectionName]?.get(String(docId)) || null;
}

async function safeSetDoc(collectionName, docId, data) {
  initFirestore();
  memoryFallback[collectionName]?.set(String(docId), data);
  if (db && firestoreReady) {
    try {
      await db.collection(collectionName).doc(String(docId)).set(data, { merge: true });
      return true;
    } catch (err) {
      console.warn(`[Firestore] Write ${collectionName}/${docId} failed (kept in memory):`, err.message);
    }
  }
  return false;
}

async function safeListCollection(collectionName, limitCount = 20) {
  initFirestore();
  if (db && firestoreReady) {
    try {
      const snap = await db.collection(collectionName)
        .orderBy('updatedAt', 'desc')
        .limit(limitCount)
        .get();
      const items = [];
      snap.forEach((doc) => {
        const d = doc.data();
        memoryFallback[collectionName]?.set(doc.id, d);
        items.push({ id: doc.id, ...d });
      });
      if (items.length > 0) return items;
    } catch (err) {
      console.warn(`[Firestore] List ${collectionName} failed, using memory cache:`, err.message);
    }
  }
  return Array.from(memoryFallback[collectionName]?.entries() || [])
    .map(([id, data]) => ({ id, ...data }))
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
    .slice(0, limitCount);
}

async function saveFeedSnapshot(section, payload, itemCount = 0) {
  const doc = {
    section,
    payload,
    itemCount,
    updatedAt: new Date().toISOString()
  };
  await safeSetDoc('feedSnapshots', section, doc);
  return doc;
}

async function getFeedSnapshot(section) {
  return safeGetDoc('feedSnapshots', section);
}

async function getFeedSnapshotsBatch(sections) {
  const unique = [...new Set((sections || []).filter(Boolean).map(String))];
  const out = {};
  if (!unique.length) return out;
  initFirestore();
  const missing = [];
  for (const s of unique) {
    const mem = memoryFallback.feedSnapshots.get(s);
    if (mem) out[s] = mem;
    else missing.push(s);
  }
  if (missing.length && db && firestoreReady) {
    try {
      const refs = missing.map((s) => db.collection('feedSnapshots').doc(s));
      const snaps = await db.getAll(...refs);
      for (const snap of snaps) {
        if (snap && snap.exists) {
          const data = snap.data();
          memoryFallback.feedSnapshots.set(snap.id, data);
          out[snap.id] = data;
        }
      }
    } catch (err) {
      console.warn('[Firestore] Batch feedSnapshots read failed:', err.message);
    }
  }
  return out;
}

async function getDocFast(collectionName, docId) {
  const cached = memoryFallback[collectionName]?.get(String(docId));
  if (cached) return cached;
  return safeGetDoc(collectionName, docId);
}

async function recordOddsPoint(gameMeta, point, openingPoint = null) {
  const gameId = String(gameMeta.gameId);
  const existing = await getDocFast('oddsHistory', gameId);
  const nowIso = new Date().toISOString();
  let points = Array.isArray(existing?.points) ? [...existing.points] : [];

  // Seed opening line if this is the first snapshot and we have an opening point distinct from current
  if (points.length === 0 && openingPoint) {
    points.push({
      ts: openingPoint.ts || new Date(Date.now() - 6 * 3600 * 1000).toISOString(),
      label: 'Open',
      spread: openingPoint.spread ?? null,
      total: openingPoint.total ?? null,
      detMl: openingPoint.detMl ?? null,
      oppMl: openingPoint.oppMl ?? null,
      detWinProb: openingPoint.detWinProb ?? null,
      source: openingPoint.source || gameMeta.provider || 'Sportsbook'
    });
  }

  const last = points[points.length - 1];
  const changed = !last ||
    last.spread !== point.spread ||
    last.total !== point.total ||
    last.detMl !== point.detMl ||
    last.detWinProb !== point.detWinProb;
  const elapsedMs = last ? (Date.now() - new Date(last.ts).getTime()) : Infinity;

  // Record if odds moved OR at least 15 minutes have passed since last timestamp
  if (changed || elapsedMs >= 15 * 60 * 1000) {
    points.push({
      ts: nowIso,
      label: point.label || 'Live',
      spread: point.spread ?? null,
      total: point.total ?? null,
      detMl: point.detMl ?? null,
      oppMl: point.oppMl ?? null,
      detWinProb: point.detWinProb ?? null,
      source: point.source || gameMeta.provider || 'Sportsbook'
    });
    if (points.length > 96) {
      points = [points[0], ...points.slice(-95)];
    }
  }

  const record = {
    gameId,
    matchup: gameMeta.matchup,
    gameDate: gameMeta.gameDate || '',
    opponent: gameMeta.opponent || '',
    opponentAbbr: gameMeta.opponentAbbr || '',
    opponentLogo: gameMeta.opponentLogo || '',
    isHome: Boolean(gameMeta.isHome),
    status: gameMeta.status || 'scheduled',
    provider: gameMeta.provider || 'ESPN BET / DraftKings',
    opening: existing?.opening || openingPoint || points[0] || point,
    latest: point,
    points,
    updatedAt: nowIso
  };

  if (changed || !existing || elapsedMs >= 15 * 60 * 1000) {
    memoryFallback.oddsHistory.set(gameId, record);
    safeSetDoc('oddsHistory', gameId, record).catch(() => {});
  }
  return record;
}

async function recordFuturesPoint(marketMeta) {
  const marketId = String(marketMeta.marketId).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100);
  const existing = await getDocFast('futuresHistory', marketId);
  const nowIso = new Date().toISOString();
  let points = Array.isArray(existing?.points) ? [...existing.points] : [];

  // If Polymarket gives 1d/1w price changes, seed earlier reference point so chart shows trend immediately
  if (points.length === 0 && typeof marketMeta.oneWeekAgoProb === 'number' && !Number.isNaN(marketMeta.oneWeekAgoProb)) {
    points.push({
      ts: new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString(),
      prob: Number(marketMeta.oneWeekAgoProb.toFixed(1)),
      label: '7d ago'
    });
  }
  if (points.length <= 1 && typeof marketMeta.oneDayAgoProb === 'number' && !Number.isNaN(marketMeta.oneDayAgoProb)) {
    points.push({
      ts: new Date(Date.now() - 24 * 3600 * 1000).toISOString(),
      prob: Number(marketMeta.oneDayAgoProb.toFixed(1)),
      label: '24h ago'
    });
  }

  const last = points[points.length - 1];
  const prob = Number(Number(marketMeta.latestProb || 0).toFixed(1));
  const changed = !last || Math.abs(last.prob - prob) >= 0.1;
  const elapsedMs = last ? (Date.now() - new Date(last.ts).getTime()) : Infinity;

  if (changed || elapsedMs >= 20 * 60 * 1000) {
    points.push({ ts: nowIso, prob, label: 'Now' });
    if (points.length > 96) {
      points = [points[0], ...points.slice(-95)];
    }
  }

  const record = {
    marketId,
    title: marketMeta.title,
    category: marketMeta.category || 'futures',
    url: marketMeta.url || 'https://polymarket.com/sports/nba',
    latestProb: prob,
    volume: Number(marketMeta.volume || 0),
    change24h: typeof marketMeta.change24h === 'number' ? Number(marketMeta.change24h.toFixed(1)) : null,
    points,
    updatedAt: nowIso
  };

  if (changed || !existing || elapsedMs >= 20 * 60 * 1000) {
    memoryFallback.futuresHistory.set(marketId, record);
    safeSetDoc('futuresHistory', marketId, record).catch(() => {});
  }
  return record;
}

async function getOrSeedCapAssets() {
  const existing = await safeGetDoc('capAssets', 'pistons-2026-27');
  if (existing && Array.isArray(existing.payroll) && existing.payroll.length > 0) {
    return existing;
  }
  await safeSetDoc('capAssets', 'pistons-2026-27', CAP_ASSETS_2026_27);
  return CAP_ASSETS_2026_27;
}

async function getOrSeedLionsCapAssets() {
  const existing = await safeGetDoc('capAssets', 'lions-2026');
  if (existing && Array.isArray(existing.payroll) && existing.payroll.length > 0) {
    return existing;
  }
  await safeSetDoc('capAssets', 'lions-2026', LIONS_CAP_ASSETS_2026);
  return LIONS_CAP_ASSETS_2026;
}

module.exports = {
  initFirestore,
  safeGetDoc,
  safeSetDoc,
  safeListCollection,
  saveFeedSnapshot,
  getFeedSnapshot,
  getFeedSnapshotsBatch,
  recordOddsPoint,
  recordFuturesPoint,
  getOrSeedCapAssets,
  getOrSeedLionsCapAssets
};
