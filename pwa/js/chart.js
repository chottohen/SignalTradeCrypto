// Graphique des prix avec les niveaux de support/resistance (lignes ou zones).
// SVG genere a la main, sans bibliotheque: l'appli reste 100% hors ligne et
// le rendu ne depend d'aucun CDN. Utilise des globales d'app.js (el, GREEN,
// RED, AMBER), de dataFetcher.js et de supportResistance.js.

const SVG_NS = "http://www.w3.org/2000/svg";
const ATH_COLOR = "#185FA5";
const MA_STYLES = [
  { key: "ma50", label: "MM50", color: "#B8620B", width: 1.3 },
  { key: "ma200", label: "MM200", color: "#7A4FA3", width: 1.8 },
];

function athDate(time) {
  return new Date(time).toLocaleDateString("fr-FR", { month: "2-digit", year: "2-digit" });
}

function svgEl(tag, attrs = {}, children = []) {
  const node = document.createElementNS(SVG_NS, tag);
  Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, v));
  children.forEach((c) => {
    if (c) node.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
  });
  return node;
}

function axisPrice(value) {
  if (value >= 1000) return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  if (value >= 1) return value.toFixed(2);
  return formatPrice(value);
}

function axisDate(time, timeframe) {
  const d = new Date(time);
  if (timeframe === "h4") return d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" });
  return d.toLocaleDateString("fr-FR", { month: "short", year: "2-digit" });
}

// Index de la bougie dont l'heure d'ouverture est la plus proche de `time`.
function indexOfTime(candles, time) {
  let lo = 0;
  let hi = candles.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (candles[mid].time < time) lo = mid + 1;
    else hi = mid;
  }
  if (lo > 0 && Math.abs(candles[lo - 1].time - time) < Math.abs(candles[lo].time - time)) return lo - 1;
  return lo;
}

function niceTicks(min, max, target = 4) {
  const raw = (max - min) / target;
  if (!(raw > 0)) return [];
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  const step = (norm < 1.5 ? 1 : norm < 3.5 ? 2 : norm < 7.5 ? 5 : 10) * mag;
  const ticks = [];
  for (let v = Math.ceil(min / step) * step; v <= max; v += step) ticks.push(Number(v.toPrecision(12)));
  return ticks;
}

// Ecarte les etiquettes de prix pour qu'elles ne se chevauchent pas.
function spreadLabels(items, minGap, top, bottom) {
  items.sort((a, b) => a.y - b.y);
  let prev = -Infinity;
  items.forEach((it) => {
    it.ly = Math.max(it.y, prev + minGap, top);
    prev = it.ly;
  });
  let next = Infinity;
  for (let i = items.length - 1; i >= 0; i--) {
    items[i].ly = Math.min(items[i].ly, next - minGap, bottom);
    next = items[i].ly;
  }
}

function drawableLevel(level, model) {
  if (model === "lines") {
    const color = level.active ? (level.kind === "support" ? GREEN : RED) : "#888780";
    return { price: level.price, low: level.price, high: level.price, color, active: level.active, touches: level.touches, firstTouch: level.firstTouch };
  }
  const color = level.role === "support" ? GREEN : level.role === "resistance" ? RED : AMBER;
  return { price: level.price, low: level.low, high: level.high, color, active: true, touches: level.touches, firstTouch: level.firstTouch };
}

function renderLevelChart({ candles, analysis, showPivots, timeframe, analysisStartTime, athLevels, maSeries }) {
  const W = 340;
  const H = 250;
  const L = 6;
  const R = 64;
  const T = 10;
  const B = 22;
  const plotW = W - L - R;
  const plotH = H - T - B;
  const rightX = L + plotW;
  const n = candles.length;
  const closes = candles.map((c) => c.close);
  // L'echelle suit le prix et, s'ils sont affiches, les moyennes mobiles.
  const scaled = maSeries ? closes.concat(maSeries.ma50, maSeries.ma200).filter((v) => v != null) : closes;
  const lo = Math.min(...scaled);
  const hi = Math.max(...scaled);
  const pad = (hi - lo) * 0.06 || hi * 0.02;
  const yMin = lo - pad;
  const yMax = hi + pad;
  const x = (i) => L + (n > 1 ? (i / (n - 1)) * plotW : 0);
  const y = (p) => T + ((yMax - p) / (yMax - yMin)) * plotH;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  const svg = svgEl("svg", {
    viewBox: `0 0 ${W} ${H}`,
    class: "level-chart",
    role: "img",
    "aria-label": "Graphique des prix avec les niveaux de support et de résistance",
  });
  const clipId = `clip-${Math.random().toString(36).slice(2, 8)}`;
  svg.appendChild(svgEl("defs", {}, [svgEl("clipPath", { id: clipId }, [svgEl("rect", { x: L, y: T, width: plotW, height: plotH })])]));

  niceTicks(yMin, yMax, 4).forEach((v) => {
    svg.appendChild(svgEl("line", { x1: L, x2: rightX, y1: y(v), y2: y(v), stroke: "#E3E1D8", "stroke-width": 1 }));
    svg.appendChild(svgEl("text", { x: L + 2, y: y(v) - 2, "font-size": 9.5, fill: "#888780" }, [axisPrice(v)]));
  });

  if (analysisStartTime) {
    const si = indexOfTime(candles, analysisStartTime);
    svg.appendChild(svgEl("rect", { x: x(si), y: T, width: rightX - x(si), height: plotH, fill: "#5F5E5A", "fill-opacity": 0.06 }));
    svg.appendChild(svgEl("text", { x: x(si) + 3, y: T + 10, "font-size": 9.5, fill: "#5F5E5A" }, ["fenêtre d'analyse"]));
  }

  const levelsGroup = svgEl("g", { "clip-path": `url(#${clipId})` });
  const labels = [];
  let hidden = 0;
  analysis.levels
    .map((l) => drawableLevel(l, analysis.model))
    .forEach((d) => {
      const visible = analysis.model === "zones" ? d.high >= yMin && d.low <= yMax : d.price >= yMin && d.price <= yMax;
      if (!visible) {
        hidden++;
        return;
      }
      const x0 = clamp(x(indexOfTime(candles, d.firstTouch)), L, rightX);
      if (analysis.model === "zones") {
        const top = y(d.high);
        levelsGroup.appendChild(
          svgEl("rect", { x: x0, y: top, width: rightX - x0, height: Math.max(2, y(d.low) - top), fill: d.color, "fill-opacity": 0.2 })
        );
        levelsGroup.appendChild(
          svgEl("line", { x1: x0, x2: rightX, y1: y(d.price), y2: y(d.price), stroke: d.color, "stroke-width": 1, "stroke-dasharray": "3 3", "stroke-opacity": 0.6 })
        );
      } else {
        levelsGroup.appendChild(
          svgEl("line", {
            x1: x0,
            x2: rightX,
            y1: y(d.price),
            y2: y(d.price),
            stroke: d.color,
            "stroke-width": d.active ? 1.4 : 1,
            "stroke-dasharray": d.active ? "5 3" : "2 3",
            "stroke-opacity": d.active ? 0.95 : 0.6,
          })
        );
      }
      labels.push({ y: y(d.price), text: `${axisPrice(d.price)}${d.touches > 1 ? ` x${d.touches}` : ""}`, color: d.color, bold: false });
    });

  const athHidden = [];
  (athLevels || []).forEach((a) => {
    if (a.price < yMin || a.price > yMax) {
      athHidden.push(a);
      return;
    }
    levelsGroup.appendChild(
      svgEl("line", { x1: L, x2: rightX, y1: y(a.price), y2: y(a.price), stroke: ATH_COLOR, "stroke-width": 1.4, "stroke-dasharray": "8 3 2 3" })
    );
    levelsGroup.appendChild(
      svgEl("text", { x: rightX - 2, y: y(a.price) - 3, "font-size": 9.5, "font-weight": 600, fill: ATH_COLOR, "text-anchor": "end" }, [
        a.current ? "ATH actuel" : `ATH ${athDate(a.time)}`,
      ])
    );
    labels.push({ y: y(a.price), text: axisPrice(a.price), color: ATH_COLOR, bold: false });
  });

  const maHidden = [];
  if (maSeries) {
    MA_STYLES.forEach(({ key, label, color, width }) => {
      const vals = maSeries[key];
      let d = "";
      vals.forEach((v, i) => {
        if (v == null) return;
        d += `${i > 0 && vals[i - 1] != null ? "L" : "M"} ${x(i).toFixed(1)},${y(v).toFixed(1)} `;
      });
      if (!d) return;
      levelsGroup.appendChild(svgEl("path", { d, fill: "none", stroke: color, "stroke-width": width, "stroke-linejoin": "round" }));
      const lastVal = vals[vals.length - 1];
      if (lastVal == null) return;
      if (lastVal < yMin || lastVal > yMax) {
        maHidden.push(`${label} à ${axisPrice(lastVal)}`);
        return;
      }
      levelsGroup.appendChild(
        svgEl("text", { x: rightX - 2, y: y(lastVal) - 3, "font-size": 9.5, "font-weight": 600, fill: color, "text-anchor": "end" }, [label])
      );
      labels.push({ y: y(lastVal), text: axisPrice(lastVal), color, bold: false });
    });
  }
  svg.appendChild(levelsGroup);

  const pts = closes.map((c, i) => `${x(i).toFixed(1)},${y(c).toFixed(1)}`);
  svg.appendChild(svgEl("path", { d: `M ${x(0).toFixed(1)},${T + plotH} L ${pts.join(" L ")} L ${x(n - 1).toFixed(1)},${T + plotH} Z`, fill: "#2C2C2A", "fill-opacity": 0.05 }));
  svg.appendChild(svgEl("polyline", { points: pts.join(" "), fill: "none", stroke: "#2C2C2A", "stroke-width": 1.5, "stroke-linejoin": "round" }));

  if (showPivots) {
    const drawPivot = (p, color) => {
      const idx = indexOfTime(candles, p.date);
      svg.appendChild(svgEl("circle", { cx: x(idx), cy: y(p.price), r: 2.8, fill: "#FFFFFF", stroke: color, "stroke-width": 1.4 }));
    };
    analysis.pivots.highs.forEach((p) => drawPivot(p, RED));
    analysis.pivots.lows.forEach((p) => drawPivot(p, GREEN));
  }

  const lastY = y(closes[n - 1]);
  svg.appendChild(svgEl("line", { x1: L, x2: rightX, y1: lastY, y2: lastY, stroke: "#2C2C2A", "stroke-width": 0.8, "stroke-dasharray": "1 3" }));
  svg.appendChild(svgEl("circle", { cx: x(n - 1), cy: lastY, r: 3, fill: "#2C2C2A" }));
  labels.push({ y: lastY, text: axisPrice(closes[n - 1]), color: "#2C2C2A", bold: true });

  spreadLabels(labels, 11, T + 4, T + plotH - 2);
  labels.forEach((it) => {
    svg.appendChild(
      svgEl("text", { x: rightX + 4, y: it.ly + 3.5, "font-size": 10.5, "font-weight": it.bold ? 700 : 500, fill: it.color }, [it.text])
    );
  });

  [0, Math.floor((n - 1) / 2), n - 1].forEach((i, k) => {
    svg.appendChild(
      svgEl("text", { x: x(i), y: H - 6, "font-size": 9.5, fill: "#5F5E5A", "text-anchor": k === 0 ? "start" : k === 2 ? "end" : "middle" }, [
        axisDate(candles[i].time, timeframe),
      ])
    );
  });

  return { svg, hidden, athHidden, maHidden };
}

// --- Onglet "Graphique" des fiches ---

async function loadChartData(entry, timeframe) {
  const source = entry.source;
  if (timeframe === "day") {
    const cfg = CONFIG.srHorizons.moyen_terme;
    // fetchCandles renvoie tout l'historique des indicateurs (600 j): on n'affiche que les derniers.
    const candles = (await fetchCandles(source)).slice(-CONFIG.chartDailyCandles);
    return { candles, analysisCandles: candles.slice(-cfg.candles), window: cfg.window, horizon: "moyen_terme" };
  }
  const horizon = timeframe === "month" ? "long_terme" : "court_terme";
  const candles = await fetchHorizonCandles(source, horizon);
  return { candles, analysisCandles: candles, window: horizonWindowFor(source, horizon), horizon };
}

// Historique mensuel complet, uniquement pour reperer les sommets de cycle
// (les 60 mois affiches ne remontent pas assez loin, ex: 2017 pour BTC).
async function loadAthLevels(source) {
  let candles;
  if (source.venue === "hyperliquid") candles = await fetchHyperliquidKlines(source.pair, "1M", 240);
  else if (source.venue === "kraken") candles = await fetchKrakenKlines(source.pair, "15d", 720);
  else candles = await fetchBinanceKlines(source.pair, "1M", 1000);
  return cycleAthLevels(candles);
}

// Historique journalier long (~5,5 ans sur Binance): le graphique mensuel
// couvre 5 ans et la MM200 doit y etre convergee (la fiche, elle, charge
// CONFIG.candlesHistory jours).
async function fetchDailyHistory(source) {
  if (source.venue === "hyperliquid") return fetchHyperliquidKlines(source.pair, "1d", 2000);
  if (source.venue === "kraken") return fetchKrakenKlines(source.pair, "1d", 720); // maximum de l'API
  const recent = await fetchBinanceKlines(source.pair, "1d", 1000);
  const older = await fetchBinanceKlines(source.pair, "1d", 1000, recent[0].time - 1);
  return older.concat(recent);
}

// Moyennes mobiles exponentielles journalieres (memes periodes que la fiche).
async function loadMovingAverages(source) {
  const daily = await fetchDailyHistory(source);
  const closes = daily.map((c) => c.close);
  return {
    times: daily.map((c) => c.time),
    ma50: ema(closes, CONFIG.emaSlow),
    ma200: ema(closes, CONFIG.emaTrend),
  };
}

// Valeur de la MM journaliere pour chaque bougie du graphique: derniere valeur
// connue a la fin de la bougie (fin de mois pour le mensuel, jour du contact
// pour le 4 h). Les valeurs avant `periode` bougies d'historique sont
// ignorees: l'EMA n'y est pas fiable.
function movingAverageSeries(candles, ma, key, period) {
  let j = 0;
  return candles.map((c, i) => {
    const limit = i + 1 < candles.length ? candles[i + 1].time - 1 : Infinity;
    if (ma.times[0] > limit) return null;
    while (j + 1 < ma.times.length && ma.times[j + 1] <= limit) j++;
    return j >= period - 1 ? ma[key][j] : null;
  });
}

function describeMa(maSeries, maHidden, maError) {
  if (maError) return ` Moyennes mobiles indisponibles : ${maError}.`;
  if (!maSeries) return "";
  const out = maHidden.length ? ` Hors échelle : ${maHidden.join(", ")}.` : "";
  return ` MM50 (orange) et MM200 (violet) : moyennes mobiles exponentielles journalières, comme sur la fiche.${out}`;
}

function describeAth(athLevels, athHidden, athError) {
  if (athError) return ` ATH indisponible : ${athError}.`;
  if (!athLevels) return "";
  const pct = Math.round(CONFIG.athDrawdownPct * 100);
  const shown = athLevels.length - athHidden.length;
  const out = athHidden.map((a) => `${a.current ? "ATH actuel" : `ATH ${athDate(a.time)}`} à ${axisPrice(a.price)}`).join(", ");
  return ` ATH (record suivi d'une baisse d'au moins ${pct}%) : ${shown} affiché(s)${out ? `, hors échelle : ${out}` : ""}.`;
}

function describeAnalysis(analysis, hidden) {
  const lv = analysis.levels;
  let text;
  if (analysis.model === "lines") {
    const active = lv.filter((l) => l.active).length;
    text = `Modèle actuel, une ligne par niveau : ${active} utilisé(s), ${lv.length - active} écarté(s) en gris (support au-dessus du cours ou résistance en dessous).`;
  } else {
    const count = (role) => lv.filter((z) => z.role === role).length;
    const tolPct = (analysis.tolerance * 100).toFixed(1);
    const atrPct = ((analysis.relAtr || 0) * 100).toFixed(1);
    text = `Modèle zones : pivots hauts et bas regroupés (écart max ${tolPct}%, soit ${CONFIG.srZoneAtrMultiplier} x l'ATR relatif de ${atrPct}%). ${count("support")} support(s), ${count("resistance")} résistance(s), ${count("contested")} contestée(s) (cours dans la zone).`;
  }
  if (hidden) text += ` ${hidden} hors échelle.`;
  return text;
}

function chartPanelEl(entry) {
  const state = { timeframe: "day", model: "lines", pivots: false, ath: false, ma: false };
  const cache = {};
  let drawToken = 0;

  const host = el("div", { class: "chart-host" });
  const caption = el("p", { class: "detail-muted chart-caption" });

  const segmented = (options, getValue, onSelect) => {
    const group = el("div", { class: "chart-seg" });
    const buttons = options.map(([value, label]) => {
      const btn = el("button", { type: "button", class: "chart-seg-btn", textContent: label });
      btn.addEventListener("click", () => {
        onSelect(value);
        refresh();
        draw();
      });
      group.appendChild(btn);
      return [value, btn];
    });
    const refresh = () => buttons.forEach(([value, btn]) => btn.classList.toggle("active", value === getValue()));
    refresh();
    return group;
  };

  const monthLabel = entry.source && entry.source.venue === "kraken" ? "15 j" : "Mois";
  const pivotsBox = el("input", { type: "checkbox", class: "chart-pivots-box" });
  pivotsBox.addEventListener("change", () => {
    state.pivots = pivotsBox.checked;
    draw();
  });

  const athBox = el("input", { type: "checkbox", class: "chart-ath-box" });
  athBox.addEventListener("change", () => {
    state.ath = athBox.checked;
    draw();
  });

  const maBox = el("input", { type: "checkbox", class: "chart-ma-box" });
  maBox.addEventListener("change", () => {
    state.ma = maBox.checked;
    draw();
  });

  const controls = el("div", { class: "chart-controls" }, [
    segmented([["h4", "4 h"], ["day", "Jour"], ["month", monthLabel]], () => state.timeframe, (v) => (state.timeframe = v)),
    segmented([["lines", "Lignes (actuel)"], ["zones", "Zones"]], () => state.model, (v) => (state.model = v)),
    el("label", { class: "chart-pivots" }, [pivotsBox, " Pivots"]),
    el("label", { class: "chart-pivots" }, [athBox, " ATH"]),
    el("label", { class: "chart-pivots" }, [maBox, " MM50/200"]),
  ]);

  async function draw() {
    const token = ++drawToken;
    host.innerHTML = "";
    host.appendChild(el("p", { class: "detail-muted", textContent: "Chargement du graphique..." }));
    try {
      if (!cache[state.timeframe]) cache[state.timeframe] = await loadChartData(entry, state.timeframe);
      if (token !== drawToken) return;
      const data = cache[state.timeframe];
      if (data.candles.length < 2) throw new Error("historique insuffisant");

      const analysis =
        state.model === "zones"
          ? buildZones(data.analysisCandles, data.window, data.horizon)
          : analyzeHorizonDetailed(data.analysisCandles, data.window, data.horizon);
      const analysisStartTime = data.analysisCandles.length < data.candles.length ? data.analysisCandles[0].time : null;

      let athLevels = null;
      let athError = null;
      if (state.ath) {
        try {
          if (!cache.ath) cache.ath = await loadAthLevels(entry.source);
          athLevels = cache.ath;
        } catch (e) {
          athError = e.message;
        }
        if (token !== drawToken) return;
      }

      let maSeries = null;
      let maError = null;
      if (state.ma) {
        try {
          if (!cache.ma) cache.ma = await loadMovingAverages(entry.source);
          maSeries = {
            ma50: movingAverageSeries(data.candles, cache.ma, "ma50", CONFIG.emaSlow),
            ma200: movingAverageSeries(data.candles, cache.ma, "ma200", CONFIG.emaTrend),
          };
        } catch (e) {
          maError = e.message;
        }
        if (token !== drawToken) return;
      }

      const { svg, hidden, athHidden, maHidden } = renderLevelChart({
        candles: data.candles,
        analysis,
        showPivots: state.pivots,
        timeframe: state.timeframe,
        analysisStartTime,
        athLevels,
        maSeries,
      });
      host.innerHTML = "";
      host.appendChild(svg);
      caption.textContent =
        describeAnalysis(analysis, hidden) + describeAth(athLevels, athHidden, athError) + describeMa(maSeries, maHidden, maError);
    } catch (e) {
      if (token !== drawToken) return;
      host.innerHTML = "";
      host.appendChild(el("p", { class: "detail-muted", textContent: `Graphique indisponible : ${e.message}` }));
      caption.textContent = "";
    }
  }

  draw();
  return el("div", { class: "chart-panel" }, [controls, host, caption]);
}
