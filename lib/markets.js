// Live Betting Markets & Prediction Market Progression Engine
// Combines ESPN live sportsbook lines + Polymarket NBA game & season futures + Firestore historical snapshots

const { PISTONS_ID, PISTONS_ABBR, americanToImpliedProb, fetchGameSummary } = require('./espn');
const { recordOddsPoint, recordFuturesPoint, safeListCollection } = require('./firestore');

const UA = 'Mozilla/5.0 (compatible; PistonsCorner/1.0)';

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

const PISTONS_PLAYERS_LOWER = [
  'cade cunningham', 'cunningham', 'jalen duren', 'duren', 'ausar thompson',
  'ron holland', 'duncan robinson', 'isaiah joe', 'john collins', 'daniss jenkins',
  'kevin huerter', 'paul reed', 'ebuka okorie', 'chaz lanier', 'javonte green',
  'tobias harris', 'jaden ivey', 'marcus sasser', 'isaiah stewart'
];

function isOpposingPlayerProp(question, groupItemTitle) {
  const q = `${question || ''} ${groupItemTitle || ''}`.toLowerCase();
  const looksLikeProp = /:\s*(points|rebounds|assists|threes|3-pointers|steals|blocks|pts|reb|ast)\b|\b(points|rebounds|assists|threes|3-pointers)\s+o\/u\b|\bover\/under\s+\d+\.?\d*\s+(points|rebounds|assists)\b/i.test(q);
  if (!looksLikeProp) return false;
  const mentionsPistons = q.includes('pistons') || q.includes('detroit') || PISTONS_PLAYERS_LOWER.some((p) => q.includes(p));
  return !mentionsPistons;
}

async function fetchPolymarketMarkets() {
  const results = [];
  const seen = new Set();
  const urls = [
    'https://gamma-api.polymarket.com/events?active=true&closed=false&limit=60&tag_slug=nba',
    'https://gamma-api.polymarket.com/markets?active=true&closed=false&limit=60&tag_slug=nba'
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
      console.warn('[Markets] Polymarket fetch warning:', err.message);
      return [];
    }
  }));

  for (const items of payloads) {
    for (const item of items) {
      // Handle event objects containing nested markets
      const subMarkets = Array.isArray(item.markets) ? item.markets : [item];
      const eventTitle = item.title || '';
      const eventSlug = item.slug || '';

      for (const m of subMarkets) {
        const text = `${eventTitle} ${m.question || ''} ${m.groupItemTitle || ''} ${m.description || ''}`.toLowerCase();
        const isPistons = text.includes('pistons') || text.includes('detroit') || text.includes('cade cunningham') || text.includes('jalen duren') || text.includes('ausar thompson');
        if (!isPistons) continue;
        if (isOpposingPlayerProp(m.question, m.groupItemTitle)) continue;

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

        // Determine Pistons probability: if binary Yes/No on Pistons question, take "Yes"; if matchup (Pistons vs Opponent), find Pistons index
        let prob = null;
        let matchedOutcome = '';
        const pIdx = outcomes.findIndex((o) => String(o).toLowerCase().includes('piston') || String(o).toLowerCase().includes('detroit'));
        if (pIdx >= 0 && prices[pIdx] !== undefined) {
          prob = Number(prices[pIdx]) * 100;
          matchedOutcome = outcomes[pIdx];
        } else {
          const yesIdx = outcomes.findIndex((o) => String(o).toLowerCase() === 'yes');
          const idx = yesIdx >= 0 ? yesIdx : 0;
          if (prices[idx] !== undefined) {
            prob = Number(prices[idx]) * 100;
            matchedOutcome = outcomes[idx] || 'Yes';
          }
        }

        if (prob === null || !Number.isFinite(prob)) continue;
        // Skip completely dead (<0.2%) or resolved (>99.8%) noise markets unless it's a game
        const isGame = text.includes(' vs ') || text.includes(' vs. ') || text.includes(' @ ');
        if (!isGame && (prob < 0.2 || prob > 99.8)) continue;

        let category = 'futures';
        if (isGame) category = 'game';
        else if (text.includes('champion') || text.includes('finals')) category = 'championship';
        else if (text.includes('eastern conference') || text.includes('east')) category = 'conference';
        else if (text.includes('division') || text.includes('central')) category = 'division';
        else if (text.includes('playoff')) category = 'playoffs';
        else if (text.includes('mvp') || text.includes('dpoy') || text.includes('most improved') || text.includes('coach')) category = 'awards';

        const oneDayChange = typeof m.oneDayPriceChange === 'number' ? m.oneDayPriceChange * 100 : null;
        const oneWeekChange = typeof m.oneWeekPriceChange === 'number' ? m.oneWeekPriceChange * 100 : null;

        const title = m.groupItemTitle && eventTitle && !m.question?.toLowerCase().includes('pistons')
          ? `${eventTitle}: ${m.groupItemTitle}`
          : (m.question || eventTitle);

        const marketVol = Number(m.volumeNum || m.volume || (subMarkets.length === 1 ? item.volume : 0) || 0);

        results.push({
          marketId: `poly_${id}`,
          title,
          category,
          matchedOutcome,
          latestProb: Number(prob.toFixed(1)),
          change24h: oneDayChange,
          oneDayAgoProb: oneDayChange !== null ? Math.max(0.1, Math.min(99.9, prob - oneDayChange)) : null,
          oneWeekAgoProb: oneWeekChange !== null ? Math.max(0.1, Math.min(99.9, prob - oneWeekChange)) : null,
          volume: marketVol,
          url: eventSlug ? `https://polymarket.com/event/${eventSlug}` : 'https://polymarket.com/sports/nba'
        });
      }
    }
  }

  // Sort by category priority then volume
  const order = { game: 0, championship: 1, conference: 2, playoffs: 3, division: 4, awards: 5, futures: 6 };
  results.sort((a, b) => (order[a.category] ?? 9) - (order[b.category] ?? 9) || b.volume - a.volume);
  return results.slice(0, 14);
}

async function collectAndGetMarkets(scheduleData, scoreboardData) {
  const candidateGames = [];

  if (scoreboardData?.pistonsGame) {
    candidateGames.push({
      id: scoreboardData.pistonsGame.id,
      date: scoreboardData.pistonsGame.date,
      state: scoreboardData.pistonsGame.state,
      scoreboardOdds: scoreboardData.pistonsGame.odds,
      home: scoreboardData.pistonsGame.home,
      away: scoreboardData.pistonsGame.away
    });
  }

  for (const g of (scheduleData?.upcomingGames || []).slice(0, 5)) {
    if (!candidateGames.some((c) => String(c.id) === String(g.id))) {
      candidateGames.push({
        id: g.id,
        date: g.date,
        state: g.state,
        isHome: g.isHome,
        opponent: g.opponent
      });
    }
  }

  // Also include the most recent completed game so fans can inspect closing line movement!
  if (scheduleData?.lastGame && !candidateGames.some((c) => String(c.id) === String(scheduleData.lastGame.id))) {
    candidateGames.push({
      id: scheduleData.lastGame.id,
      date: scheduleData.lastGame.date,
      state: 'post',
      isHome: scheduleData.lastGame.isHome,
      opponent: scheduleData.lastGame.opponent
    });
  }

  const [polyMarkets, summaries] = await Promise.all([
    fetchPolymarketMarkets(),
    Promise.all(candidateGames.slice(0, 5).map((g) => fetchGameSummary(g.id).catch(() => null)))
  ]);

  // Persist Polymarket futures/game markets into Firestore in parallel
  const persistedFutures = await Promise.all(polyMarkets.map((pm) => recordFuturesPoint(pm)));

  // Persist ESPN sportsbook odds for each candidate Pistons game in parallel
  const trackedGames = (await Promise.all(summaries.map(async (summary, i) => {
    const cand = candidateGames[i];
    if (!summary) return null;

    const detComp = summary.competitors.find((c) => c.id === PISTONS_ID || c.abbr === PISTONS_ABBR);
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
        gameId: summary.id,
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
      gameId: summary.id,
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
    : (await safeListCollection('futuresHistory', 40)).filter((f) => String(f.marketId || f.id).startsWith('poly_')).slice(0, 14);

  return {
    games: trackedGames,
    futures: storedFutures,
    updatedAt: new Date().toISOString()
  };
}

module.exports = {
  collectAndGetMarkets,
  fetchPolymarketMarkets
};
