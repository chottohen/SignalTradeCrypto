// Port de support_resistance.py
// Chaque horizon (court/moyen/long terme) utilise sa propre granularite de
// bougies (4h / journalier / mensuel-15j), voir CONFIG.srHorizons et
// buildHorizonData() dans app.js pour la construction des donnees par
// horizon avant l'appel a analyzeSymbol().

function swingPoints(candles, window) {
  const closes = candles.map((c) => c.close);
  const n = closes.length;
  const highs = [];
  const lows = [];
  for (let i = window; i < n - window; i++) {
    const slice = closes.slice(i - window, i + window + 1);
    const maxVal = Math.max(...slice);
    const minVal = Math.min(...slice);
    if (closes[i] === maxVal) highs.push({ date: candles[i].time, price: closes[i] });
    if (closes[i] === minVal) lows.push({ date: candles[i].time, price: closes[i] });
  }
  return { highs, lows };
}

function clusterPivots(points, kind, horizon, tolerancePct) {
  if (points.length === 0) return [];
  const ordered = [...points].sort((a, b) => a.price - b.price);
  const clusters = [];
  for (const p of ordered) {
    if (clusters.length > 0) {
      const lastCluster = clusters[clusters.length - 1];
      const mean = lastCluster.reduce((s, x) => s + x.price, 0) / lastCluster.length;
      if (Math.abs(p.price - mean) / mean <= tolerancePct) {
        lastCluster.push(p);
        continue;
      }
    }
    clusters.push([p]);
  }
  return clusters.map((c) => ({
    price: c.reduce((s, p) => s + p.price, 0) / c.length,
    kind,
    horizon,
    touches: c.length,
    firstTouch: c.reduce((min, p) => (p.date < min ? p.date : min), c[0].date),
    lastTouch: c.reduce((max, p) => (p.date > max ? p.date : max), c[0].date),
  }));
}

function findLevels(candles, window, horizon, tolerancePct = CONFIG.srTolerancePct) {
  const { highs, lows } = swingPoints(candles, window);
  const resistances = clusterPivots(highs, "resistance", horizon, tolerancePct);
  const supports = clusterPivots(lows, "support", horizon, tolerancePct);
  return [...resistances, ...supports].sort((a, b) => a.price - b.price);
}

// horizonData: { court_terme?: {candles, window}, moyen_terme?: {candles,
// window}, long_terme?: {candles, window} } - seuls les horizons realises
// fournis les fournis (voir HORIZON_SETS/buildHorizonData dans app.js: un
// meme actif peut n'avoir que le long terme calcule, ou les 3, selon la
// vue qui en a besoin).
function analyzeSymbol(currentPrice, horizonData) {
  const horizonKeys = Object.keys(horizonData);
  let all = [];
  for (const horizon of horizonKeys) {
    const data = horizonData[horizon];
    if (!data || !data.candles || data.candles.length === 0) continue;
    all = all.concat(findLevels(data.candles, data.window, horizon));
  }

  const maxPerSide = CONFIG.srLevelsPerSide * Math.max(horizonKeys.length, 1);
  const support = all
    .filter((l) => l.kind === "support" && l.price < currentPrice)
    .sort((a, b) => a.price - b.price)
    .slice(-maxPerSide);
  const resistance = all
    .filter((l) => l.kind === "resistance" && l.price > currentPrice)
    .sort((a, b) => a.price - b.price)
    .slice(0, maxPerSide);

  return { support, resistance };
}

function nearestPair(levels, currentPrice) {
  const supports = (levels && levels.support) || [];
  const resistances = (levels && levels.resistance) || [];
  const nearestSupport = supports.length
    ? supports.reduce((a, b) => (currentPrice - a.price < currentPrice - b.price ? a : b))
    : null;
  const nearestResistance = resistances.length
    ? resistances.reduce((a, b) => (a.price - currentPrice < b.price - currentPrice ? a : b))
    : null;
  return { nearestSupport, nearestResistance };
}

// --- Sommets de cycle (ATH anciens) ---

// Parcourt l'historique et garde chaque record absolu qui a ete suivi d'une
// baisse d'au moins `drawdownPct` (sur les plus bas) avant d'etre depasse: ce
// sont les sommets de cycle. Le dernier record (ATH actuel) est toujours
// renvoye avec current = true. Un record depasse sans baisse suffisante
// n'est qu'une etape de la meme hausse, il n'est pas garde.
function cycleAthLevels(candles, drawdownPct = CONFIG.athDrawdownPct) {
  if (!candles.length) return [];
  const peaks = [];
  let cur = { time: candles[0].time, price: candles[0].high, confirmed: false };
  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    if (c.high > cur.price) {
      if (cur.confirmed) peaks.push(cur);
      cur = { time: c.time, price: c.high, confirmed: false };
    } else if (c.low <= cur.price * (1 - drawdownPct)) {
      cur.confirmed = true;
    }
  }
  peaks.push(cur);
  return peaks.map((p, i) => ({ price: p.price, time: p.time, current: i === peaks.length - 1 }));
}

// --- Vue detaillee d'un horizon, pour le graphique des fiches ---

function lastFinite(values) {
  for (let i = values.length - 1; i >= 0; i--) {
    if (Number.isFinite(values[i])) return values[i];
  }
  return null;
}

// Modele actuel de l'appli (une ligne par niveau), mais en gardant aussi les
// niveaux que analyzeSymbol() ecarte: un support au-dessus du cours ou une
// resistance en dessous n'est pas utilise (active = false).
function analyzeHorizonDetailed(candles, window, horizon) {
  const currentPrice = candles[candles.length - 1].close;
  const levels = findLevels(candles, window, horizon).map((l) => ({
    ...l,
    active: (l.kind === "support" && l.price < currentPrice) || (l.kind === "resistance" && l.price > currentPrice),
  }));
  return { model: "lines", levels, pivots: swingPoints(candles, window), currentPrice };
}

// Modele "zones" propose: tous les pivots (hauts et bas) sont regroupes dans
// des bandes dont la largeur suit la volatilite de la granularite (ATR), au
// lieu d'une tolerance fixe de 2%. Le role (support/resistance) vient de la
// position de la bande par rapport au cours, donc un niveau franchi change de
// role au lieu d'etre ignore. "contested" = le cours est dans la bande.
function buildZones(candles, window, horizon) {
  const currentPrice = candles[candles.length - 1].close;
  const { highs, lows } = swingPoints(candles, window);
  const relAtr = lastFinite(relativeAtr(candles, CONFIG.atrPeriod));
  // Tolerance en fraction du prix du niveau (et non du cours actuel): une zone
  // a 82k garde sa largeur meme si le cours est tombe a 48k.
  const tolerance = relAtr > 0 ? CONFIG.srZoneAtrMultiplier * relAtr : CONFIG.srTolerancePct;

  const points = [...highs.map((p) => ({ ...p, side: "high" })), ...lows.map((p) => ({ ...p, side: "low" }))].sort(
    (a, b) => a.price - b.price
  );
  const clusters = [];
  for (const p of points) {
    const last = clusters[clusters.length - 1];
    if (last) {
      const mean = last.reduce((s, x) => s + x.price, 0) / last.length;
      if (Math.abs(p.price - mean) <= tolerance * mean) {
        last.push(p);
        continue;
      }
    }
    clusters.push([p]);
  }

  const zones = clusters.map((c) => {
    const prices = c.map((p) => p.price);
    const low = Math.min(...prices) * (1 - tolerance / 2);
    const high = Math.max(...prices) * (1 + tolerance / 2);
    let role = "contested";
    if (high < currentPrice) role = "support";
    else if (low > currentPrice) role = "resistance";
    return {
      price: prices.reduce((s, x) => s + x, 0) / prices.length,
      low,
      high,
      role,
      horizon,
      touches: c.length,
      highsCount: c.filter((p) => p.side === "high").length,
      lowsCount: c.filter((p) => p.side === "low").length,
      firstTouch: Math.min(...c.map((p) => p.date)),
      lastTouch: Math.max(...c.map((p) => p.date)),
    };
  });
  return { model: "zones", levels: zones, pivots: { highs, lows }, currentPrice, relAtr, tolerance };
}
