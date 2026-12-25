// Live Betting Markets & Prediction Market Progression Engine for Detroit Lions (NFL)

const { LIONS_ID, LIONS_ABBR, americanToImpliedProb, fetchLionsGameSummary } = require('./lionsEspn');
const { recordOddsPoint, recordFuturesPoint, safeListCollection } = require('./firestore');

const UA = 'Mozilla/5.0 (compatible; PistonsLionsHub/1.0)';

function parseSpreadNum(str) {
  if (typeof str === 'number' && Number.isFinite(str)) return str;
  if (!str) return null;
  const n = Number(String(str).replace(/[^0-9.+-]/g, ''));
  return Number.isFinite(n) ? n : null;
}

function parseMlNum(val) {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (!val) return null;
  const s = String(val).trim().toUpperCase();
  if (s === 'EVEN' || s === 'PK') return 100;
  const n = Number(s.replace(/[^0-9+-]/g, ''));
  return Number.isFinite(n) && n !== 0 ? n : null;
}

function normalizeProvider(name) {
  if (!name) return 'Sportsbook';
  return String(name).replace(/\bDraft\s+Kings\b/gi, 'DraftKings').trim();
}

const LIONS_PLAYERS_LOWER = [
  'jared goff', 'goff', 'jahmyr gibbs', 'gibbs', 'amon-ra', 'st. brown',
  'aidan hutchinson', 'hutchinson', 'jameson williams', 'sam laporta', 'laporta',
  'david montgomery', 'montgomery', 'penei sewell', 'brian branch', 'kerby joseph',
  'jack campbell', 'dan campbell'
];

function isOpposingNflProp(question, groupItemTitle) {
  const q = `${question || ''} ${groupItemTitle || ''}`.toLowerCase();
  const looksLikeProp = /:\s*(passing|rushing|receiving|yards|touchdowns|receptions|interceptions|tds)\b|\b(passing|rushing|receiving)\s+yards\b|\banytime\s+td\b/i.test(q);
  if (!looksLikeProp) return false;
  const mentionsLions = q.includes('lions') || q.includes('detroit') || LIONS_PLAYERS_LOWER.some((p) => q.includes(p));
  return !mentionsLions;
}

async function fetchLionsPolymarket() {
  const results = [];
  const seen = new Set();
  const urls = [
    'https://gamma-api.polymarket.com/events?active=true&closed=false&limit=70&tag_slug=nfl',
    'https://gamma-api.polymarket.com/markets?active=true&closed=false&limit=70&tag_slug=nfl'
  ];

  const payloads = await Promise.all(urls.map(async (url) => {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': UA, Accept: 'application/json' },
        signal: AbortSignal.timeout(5500)
      });
      if (!res.ok) return [];
      const payload = await res.json();
      return Array.isArray(payload) ? payload : [];
    } catch (err) {
      console.warn('[Lions Markets] Polymarket fetch warning:', err.message);
      return [];
    }
  }));

  for (const items of payloads) {
    for (const item of items) {
      const subMarkets = Array.isArray(item.markets) ? item.markets : [item];
      const eventTitle = item.title || '';
      const eventSlug = item.slug || '';

      for (const m of subMarkets) {
        const text = `${eventTitle} ${m.question || ''} ${m.groupItemTitle || ''}`.toLowerCase();
        const isLions = text.includes('lions') || text.includes('detroit') || text.includes('jared goff') || text.includes('jahmyr gibbs') || text.includes('amon-ra') || text.includes('aidan hutchinson') || text.includes('dan campbell');
        if (!isLions || text.includes('pistons') || text.includes('red wings') || text.includes('tigers')) continue;
        if (isOpposingNflProp(m.question, m.groupItemTitle)) continue;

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
        const lIdx = outcomes.findIndex((o) => String(o).toLowerCase().includes('lions') || String(o).toLowerCase().includes('detroit'));
        if (lIdx >= 0 && prices[lIdx] !== undefined) {
          prob = Number(prices[lIdx]) * 100;
        } else {
          const yesIdx = outcomes.findIndex((o) => String(o).toLowerCase() === 'yes');
          const idx = yesIdx >= 0 ? yesIdx : 0;
          if (prices[idx] !== undefined) prob = Number(prices[idx]) * 100;
        }
        if (prob === null || !Number.isFinite(prob)) continue;

        const isGame = text.includes(' vs ') || text.includes(' vs. ') || text.includes(' @ ');
        if (!isGame && (prob < 0.2 || prob > 99.8)) continue;

        let category = 'futures';
        if (isGame) category = 'game';
        else if (text.includes('super bowl')) category = 'super bowl';
        else if (text.includes('nfc championship') || text.includes('nfc champion') || text.includes('nfc')) category = 'nfc';
        else if (text.includes('nfc north') || text.includes('division')) category = 'division';
        else if (text.includes('playoff')) category = 'playoffs';
        else if (text.includes('mvp') || text.includes('opoy') || text.includes('dpoy') || text.includes('coach')) category = 'awards';

        const oneDayChange = typeof m.oneDayPriceChange === 'number' ? m.oneDayPriceChange * 100 : null;
        const oneWeekChange = typeof m.oneWeekPriceChange === 'number' ? m.oneWeekPriceChange * 100 : null;
        const title = m.groupItemTitle && eventTitle && !m.question?.toLowerCase().includes('lions')
          ? `${eventTitle}: ${m.groupItemTitle}`
          : (m.question || eventTitle);

        const marketVol = Number(m.volumeNum || m.volume || (subMarkets.length === 1 ? item.volume : 0) || 0);

        results.push({
          marketId: `nfl_poly_${id}`,
          title,
          category,
          latestProb: Number(prob.toFixed(1)),
          change24h: oneDayChange,
          oneDayAgoProb: oneDayChange !== null ? Math.max(0.1, Math.min(99.9, prob - oneDayChange)) : null,
          oneWeekAgoProb: oneWeekChange !== null ? Math.max(0.1, Math.min(99.9, prob - oneWeekChange)) : null,
          volume: marketVol,
          url: eventSlug ? `https://polymarket.com/event/${eventSlug}` : 'https://polymarket.com/sports/nfl'
        });
      }
    }
  }

  const order = { game: 0, 'super bowl': 1, nfc: 2, division: 3, playoffs: 4, awards: 5, futures: 6 };
  results.sort((a, b) => (order[a.category] ?? 9) - (order[b.category] ?? 9) || b.volume - a.volume);
  return results.slice(0, 14);
}

async function collectAndGetLionsMarkets(scheduleData, scoreboardData) {
  const candidates = [];

  if (scoreboardData?.lionsGame) {
    candidates.push({ id: scoreboardData.lionsGame.id, date: scoreboardData.lionsGame.date, state: scoreboardData.lionsGame.state });
  }
  for (const g of (scheduleData?.upcomingGames || []).slice(0, 4)) {
    if (!candidates.some((c) => String(c.id) === String(g.id))) {
      candidates.push({ id: g.id, date: g.date, state: g.state });
    }
  }
  if (scheduleData?.lastGame && !candidates.some((c) => String(c.id) === String(scheduleData.lastGame.id))) {
    candidates.push({ id: scheduleData.lastGame.id, date: scheduleData.lastGame.date, state: 'post' });
  }

  const [polyMarkets, summaries] = await Promise.all([
    fetchLionsPolymarket(),
    Promise.all(candidates.slice(0, 4).map((g) => fetchLionsGameSummary(g.id).catch(() => null)))
  ]);

  const persistedFutures = await Promise.all(polyMarkets.map((pm) => recordFuturesPoint(pm)));

  const trackedGames = (await Promise.all(summaries.map(async (summary, i) => {
    const cand = candidates[i];
    if (!summary) return null;

    const detComp = summary.competitors.find((c) => c.id === LIONS_ID || c.abbr === LIONS_ABBR);
    const oppComp = summary.competitors.find((c) => c !== detComp);
    if (!detComp || !oppComp) return null;

    const isHome = detComp.homeAway === 'home';
    const matchup = isHome ? `${oppComp.abbr} @ DET` : `DET @ ${oppComp.abbr}`;
    const primaryBook = summary.pickcenter?.[0] || null;

    if (primaryBook) {
      const providerName = normalizeProvider(primaryBook.provider);
      let detSpread = null;
      if (primaryBook.spread !== null && primaryBook.spread !== undefined) {
        const raw = Number(primaryBook.spread);
        if (Number.isFinite(raw)) detSpread = isHome ? raw : -raw;
      }
      const detMl = parseMlNum(isHome ? primaryBook.homeMl : primaryBook.awayMl);
      const oppMl = parseMlNum(isHome ? primaryBook.awayMl : primaryBook.homeMl);
      const detWinProb = americanToImpliedProb(detMl) ?? (isHome ? primaryBook.homeWinPct : primaryBook.awayWinPct) ?? null;

      const matchingPoly = persistedFutures.find((f) =>
        f.category === 'game' &&
        (f.title.toLowerCase().includes(oppComp.name.toLowerCase().split(' ').pop()) ||
         f.title.toLowerCase().includes(oppComp.abbr.toLowerCase()))
      );

      let openSpread = parseSpreadNum(primaryBook.openSpread);
      if (openSpread !== null && !isHome) openSpread = -openSpread;
      const openTotal = parseSpreadNum(primaryBook.openTotal);
      const openDetMl = parseMlNum(isHome ? primaryBook.openHomeMl : primaryBook.openAwayMl);
      const openOppMl = parseMlNum(isHome ? primaryBook.openAwayMl : primaryBook.openHomeMl);

      const openingPoint = (openSpread !== null || openTotal !== null || openDetMl !== null) ? {
        spread: openSpread ?? detSpread,
        total: openTotal ?? primaryBook.overUnder,
        detMl: openDetMl ?? detMl,
        oppMl: openOppMl ?? oppMl,
        detWinProb: americanToImpliedProb(openDetMl) ?? detWinProb,
        source: `${providerName} (Open)`
      } : null;

      const currentPoint = {
        label: summary.state === 'in' ? 'Live' : (summary.state === 'post' ? 'Close' : 'Current'),
        spread: detSpread,
        total: primaryBook.overUnder ?? null,
        detMl,
        oppMl,
        detWinProb: detWinProb !== null ? Number(Number(detWinProb).toFixed(1)) : null,
        polyWinProb: matchingPoly ? matchingPoly.latestProb : null,
        source: providerName
      };

      const record = await recordOddsPoint({
        gameId: `nfl_${summary.id}`,
        matchup,
        gameDate: summary.date || cand.date,
        opponent: oppComp.name,
        opponentAbbr: oppComp.abbr,
        opponentLogo: oppComp.logo,
        isHome,
        status: summary.state,
        provider: providerName
      }, currentPoint, openingPoint);

      return { ...record, allBooks: (summary.pickcenter || []).map((b) => ({ ...b, provider: normalizeProvider(b.provider) })), polymarket: matchingPoly || null };
    }

    return {
      gameId: `nfl_${summary.id}`,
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

  const allStoredFutures = persistedFutures.length > 0
    ? persistedFutures
    : (await safeListCollection('futuresHistory', 25)).filter((f) => String(f.marketId || f.id).startsWith('nfl_'));

  return {
    games: trackedGames,
    futures: allStoredFutures,
    updatedAt: new Date().toISOString()
  };
}

module.exports = {
  collectAndGetLionsMarkets,
  fetchLionsPolymarket
};
