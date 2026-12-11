// Bloc "Detenteurs long terme" (BTC uniquement) de l'onglet Details.
//
// Source: BGeometrics (bitcoin-data.com), formule gratuite: sans cle, acces
// navigateur autorise, 10 requetes/heure et 15/jour (par adresse IP), 4 ans
// d'historique. Certaines series (SOPR, NUPL) ont jusqu'a 7 jours de retard:
// les 7 derniers jours sont reserves a l'abonnement. D'ou le cache de 24 h et
// l'affichage de la date de chaque donnee.
//
// Ces indicateurs mesurent ce que les detenteurs long terme DEPENSENT (pieces
// restees longtemps inactives puis remises en mouvement), pas ce qu'ils
// accumulent. Utilise des globales d'app.js (el, GREEN, GRAY) et de chart.js
// (svgEl).

const HOLDERS_BASE_URL = "https://bitcoin-data.com/v1";
const HOLDERS_CACHE_KEY = "signaltrade_holders_v1";
const HOLDERS_SERIES = {
  sopr: { path: "lth-sopr", field: "lthSopr" },
  nupl: { path: "nupl-lth", field: "nuplLth" },
  profit: { path: "realized_profit_lth", field: "realizedProfitLth" },
  loss: { path: "realized_loss_lth", field: "realizedLossLth" },
};

async function fetchHolderSeries(spec, startDay) {
  const resp = await fetch(`${HOLDERS_BASE_URL}/${spec.path}?startday=${startDay}`);
  if (resp.status === 429) throw new Error("limite de requêtes de la source atteinte");
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const raw = await resp.json();
  if (!Array.isArray(raw)) throw new Error("réponse inattendue de la source");
  // Les montants arrivent parfois sous forme de texte: on convertit toujours.
  return raw.map((r) => ({ d: r.d, v: Number(r[spec.field]) })).filter((r) => r.d && Number.isFinite(r.v));
}

// Renvoie { series, fetchedAt, stale }. Cache localStorage de holdersCacheHours;
// en cas d'echec reseau, une donnee perimee vaut mieux que rien (stale = true).
async function loadHolderData() {
  let cached = null;
  try {
    cached = JSON.parse(localStorage.getItem(HOLDERS_CACHE_KEY));
  } catch (e) {
    cached = null;
  }
  const ageMs = cached ? Date.now() - cached.fetchedAt : Infinity;
  if (cached && ageMs < CONFIG.holdersCacheHours * 3600 * 1000) return { ...cached, stale: false };

  const startDay = new Date(Date.now() - CONFIG.holdersWindowDays * 86400000).toISOString().slice(0, 10);
  try {
    const entries = await Promise.all(
      Object.entries(HOLDERS_SERIES).map(async ([key, spec]) => [key, await fetchHolderSeries(spec, startDay)])
    );
    const fresh = { series: Object.fromEntries(entries), fetchedAt: Date.now() };
    try {
      localStorage.setItem(HOLDERS_CACHE_KEY, JSON.stringify(fresh));
    } catch (e) {
      // stockage plein ou indisponible: on affiche quand meme
    }
    return { ...fresh, stale: false };
  } catch (e) {
    if (cached) return { ...cached, stale: true };
    throw e;
  }
}

function holderDaysBehind(dateStr) {
  return Math.floor((Date.now() - Date.parse(`${dateStr}T00:00:00Z`)) / 86400000);
}

function holderDateLabel(dateStr) {
  return new Date(`${dateStr}T00:00:00Z`).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", timeZone: "UTC" });
}

function holderUsd(value) {
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 1e9) return `${sign}${(abs / 1e9).toFixed(1)} Md$`;
  return `${sign}${Math.round(abs / 1e6)} M$`;
}

function holderMean(values) {
  return values.reduce((s, v) => s + v, 0) / values.length;
}

// Profits et pertes realises sur les `days` derniers jours communs aux deux series.
function realizedOver(series, days) {
  const loss = new Map(series.loss.map((r) => [r.d, r.v]));
  const common = series.profit.filter((r) => loss.has(r.d)).slice(-days);
  return {
    profit: common.reduce((s, r) => s + r.v, 0),
    loss: common.reduce((s, r) => s + loss.get(r.d), 0), // negatif
    days: common.length,
  };
}

// Lecture en francais: qui domine entre ventes a profit et ventes a perte.
function holderVerdict(realized7) {
  const profit = realized7.profit;
  const lossAbs = Math.abs(realized7.loss);
  if (!realized7.days || (profit === 0 && lossAbs === 0)) return null;
  const ratio = lossAbs === 0 ? Infinity : profit / lossAbs;
  const detail = `profits réalisés ${holderUsd(profit)}, pertes réalisées ${holderUsd(-lossAbs)}`;
  if (ratio <= 1 / CONFIG.holdersBalanceRatio) {
    return `Sur ${realized7.days} jours, les détenteurs long terme dépensent surtout à perte (${detail}).`;
  }
  if (ratio >= CONFIG.holdersBalanceRatio) {
    return `Sur ${realized7.days} jours, les détenteurs long terme dépensent surtout avec profit : prises de bénéfices (${detail}).`;
  }
  return `Sur ${realized7.days} jours, les détenteurs long terme dépensent à parts comparables à profit et à perte (${detail}).`;
}

function holderSparkline(points) {
  const W = 340;
  const H = 70;
  const L = 22;
  const R = 6;
  const T = 6;
  const B = 6;
  const vals = points.map((p) => p.v);
  const lo = Math.min(...vals, 0.9);
  const hi = Math.max(...vals, 1.1);
  const x = (i) => L + (points.length > 1 ? (i / (points.length - 1)) * (W - L - R) : 0);
  const y = (v) => T + ((hi - v) / (hi - lo)) * (H - T - B);
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "holders-spark", role: "img", "aria-label": "SOPR des détenteurs long terme sur 90 jours" });
  svg.appendChild(svgEl("line", { x1: L, x2: W - R, y1: y(1), y2: y(1), stroke: "#888780", "stroke-width": 1, "stroke-dasharray": "4 3" }));
  svg.appendChild(svgEl("text", { x: 2, y: y(1) + 3, "font-size": 9.5, fill: "#5F5E5A" }, ["1"]));
  svg.appendChild(
    svgEl("polyline", {
      points: points.map((p, i) => `${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join(" "),
      fill: "none",
      stroke: "#2C2C2A",
      "stroke-width": 1.4,
      "stroke-linejoin": "round",
    })
  );
  const last = points[points.length - 1];
  svg.appendChild(svgEl("circle", { cx: x(points.length - 1), cy: y(last.v), r: 2.8, fill: "#2C2C2A" }));
  return svg;
}

function renderHolderBlock(container, data) {
  const { series, stale, fetchedAt } = data;
  container.innerHTML = "";

  const lastOf = (key) => series[key][series[key].length - 1];
  if (!series.sopr.length || !series.nupl.length) {
    container.appendChild(el("p", { class: "detail-muted", textContent: "Données on-chain vides pour la période." }));
    return;
  }

  const sopr = lastOf("sopr");
  const nupl = lastOf("nupl");
  const sopr7 = holderMean(series.sopr.slice(-7).map((r) => r.v));
  const r7 = realizedOver(series, 7);
  const r30 = realizedOver(series, 30);

  const verdict = holderVerdict(r7);
  if (verdict) container.appendChild(el("p", { class: "holders-verdict", textContent: verdict }));

  const signedUsd = (v) => `${v >= 0 ? "+" : ""}${holderUsd(v)}`;
  container.appendChild(
    el("div", { class: "kv-grid" }, [
      kvCell("SOPR LTH", sopr.v.toFixed(2), `moy. 7 j : ${sopr7.toFixed(2)} · sous 1 = dépenses à perte`),
      kvCell("NUPL LTH", nupl.v.toFixed(2), nupl.v < 0 ? "en perte latente" : "en profit latent"),
      kvCell(`Réalisé ${r7.days} j`, signedUsd(r7.profit + r7.loss), `profits ${holderUsd(r7.profit)} · pertes ${holderUsd(r7.loss)}`),
      kvCell(`Réalisé ${r30.days} j`, signedUsd(r30.profit + r30.loss), `profits ${holderUsd(r30.profit)} · pertes ${holderUsd(r30.loss)}`),
    ])
  );

  container.appendChild(holderSparkline(series.sopr.slice(-90)));
  container.appendChild(el("p", { class: "detail-muted", textContent: "SOPR des détenteurs long terme, 90 derniers jours (ligne pointillée = 1)." }));

  const pl = lastOf("profit");
  const dates =
    `SOPR et NUPL : ${holderDateLabel(sopr.d)} (J-${holderDaysBehind(sopr.d)}) · ` +
    `profits/pertes : ${holderDateLabel(pl.d)} (J-${holderDaysBehind(pl.d)}).`;
  container.appendChild(
    el("p", {
      class: "detail-muted",
      textContent:
        `Dernière donnée : ${dates} La formule gratuite de la source retarde certaines séries jusqu'à 7 jours.` +
        (stale ? ` Source injoignable : données en cache du ${new Date(fetchedAt).toLocaleDateString("fr-FR")}.` : ""),
    })
  );
  container.appendChild(
    el("p", {
      class: "detail-muted",
      textContent:
        "Ces indicateurs mesurent ce que les détenteurs long terme dépensent (pièces longtemps inactives remises en mouvement), pas ce qu'ils accumulent. Information seule : aucune valeur prédictive démontrée. Source : BGeometrics.",
    })
  );
}

// Le chargement est declenche par la fiche a la premiere ouverture de l'onglet
// Details (node.loadHolders), pas a la creation: 4 requetes par jour au plus.
function holdersBlockEl() {
  const container = el("div", { class: "holders-block" });
  let started = false;
  container.loadHolders = async () => {
    if (started) return;
    started = true;
    container.appendChild(el("p", { class: "detail-muted", textContent: "Chargement des données on-chain..." }));
    try {
      renderHolderBlock(container, await loadHolderData());
    } catch (e) {
      container.innerHTML = "";
      container.appendChild(el("p", { class: "detail-muted", textContent: `Données on-chain indisponibles : ${e.message}.` }));
      started = false; // nouvel essai a la prochaine ouverture
    }
  };
  return container;
}
