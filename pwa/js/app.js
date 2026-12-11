// Port de html_report.py — rendu DOM cote client, memes couleurs/regles.

const LABEL_STYLE = {
  ACHAT: { text: "Achat", bg: "#EAF3DE", color: "#173404", border: null },
  VENTE: { text: "Vente", bg: "#FCEBEB", color: "#501313", border: null },
  CALME: { text: "Calme", bg: "#F1EFE8", color: "#2C2C2A", border: null },
  ALLEGER: { text: "Alléger", bg: "#FAEEDA", color: "#412402", border: null },
  RENFORCER: { text: "Renforcer", bg: "#FFFFFF", color: "#173404", border: "#3B6D11" },
  A_SURVEILLER: { text: "A surveiller", bg: "#FFFFFF", color: "#2C2C2A", border: "#888780" },
};
const GREEN = "#3B6D11";
const RED = "#A32D2D";
const AMBER = "#854F0B";
const GRAY = "#5F5E5A";

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  Object.entries(props).forEach(([k, v]) => {
    if (k === "class") node.className = v;
    else if (k === "style") node.setAttribute("style", v);
    else node[k] = v;
  });
  (Array.isArray(children) ? children : [children]).forEach((c) => {
    if (c) node.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
  });
  return node;
}

function badgeEl(label) {
  const style = LABEL_STYLE[label] || LABEL_STYLE.A_SURVEILLER;
  const borderCss = style.border ? `border:1px solid ${style.border};` : "border:none;";
  return el("span", {
    class: "badge",
    style: `background:${style.bg};color:${style.color};${borderCss}`,
    textContent: style.text,
  });
}

function variationCell(label, value) {
  let color = GRAY;
  let arrow = "▪";
  let text = "n/d";
  if (value !== null && value !== undefined) {
    if (Math.abs(value) < 0.1) {
      color = GRAY;
      arrow = "▪";
    } else if (value > 0) {
      color = GREEN;
      arrow = "▲";
    } else {
      color = RED;
      arrow = "▼";
    }
    text = `${arrow} ${Math.abs(value).toFixed(1)}%`;
  }
  return el("div", {}, [
    el("p", { class: "var-label", textContent: label }),
    el("p", { class: "var-value", style: `color:${color};`, textContent: text }),
  ]);
}

function levelBlock(kindLabel, level, currentPrice, highlightColor, bordered) {
  if (!level) return null;
  const distancePct = ((level.price - currentPrice) / currentPrice) * 100;
  const distanceAbs = level.price - currentPrice;
  const days = Math.floor((Date.now() - level.lastTouch) / (1000 * 3600 * 24));
  const color = highlightColor || "#2C2C2A";
  const metaColor = highlightColor || GRAY;
  const weight = highlightColor ? "600" : "400";
  const sign = distanceAbs >= 0 ? "+" : "-";

  return el("div", { class: bordered ? "level-block bordered" : "level-block" }, [
    el("div", { class: "level-top" }, [
      el("p", { class: "level-label", style: `color:${color};font-weight:${weight};`, textContent: kindLabel }),
      el("p", { class: "level-price", textContent: formatPrice(level.price) }),
    ]),
    el("p", {
      class: "level-meta",
      style: `color:${metaColor};`,
      textContent: `${distancePct >= 0 ? "+" : ""}${distancePct.toFixed(1)}% (${sign}${formatPrice(Math.abs(distanceAbs))}) · touché il y a ${days} j`,
    }),
  ]);
}

function supertrendEl(status) {
  if (!status) return null;
  const color = status.direction === "HAUSSIER" ? GREEN : RED;
  const flipNote = status.flippedToday ? " · retournement aujourd'hui" : "";
  return el("p", {
    class: "supertrend-tag",
    style: `color:${color};`,
    textContent: `Supertrend (suivi serré) : ${status.direction.toLowerCase()} depuis ${status.daysInDirection} j${flipNote}`,
  });
}

function crossProximityEl(cp) {
  if (!cp) return null;
  const label = cp.pendingType === "golden" ? "Golden cross" : "Death cross";
  const levelLabel = cp.level === "imminent" ? "imminent" : "en approche";
  const color = cp.level === "imminent" ? RED : AMBER;
  const sign = cp.gapPct >= 0 ? "+" : "";
  return el("p", {
    class: "cross-proximity-tag",
    style: `color:${color};`,
    textContent: `⚠ ${label} ${levelLabel} (écart MM50/MM200 : ${sign}${cp.gapPct.toFixed(1)}%)`,
  });
}

function starEl(symbol) {
  const fav = isFavorite(symbol);
  const btn = el("button", {
    class: fav ? "star-btn favorite" : "star-btn",
    type: "button",
    "aria-label": fav ? "Retirer des favoris" : "Ajouter aux favoris",
    textContent: fav ? "★" : "☆",
  });
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleFavorite(symbol);
    favoriteEntriesLoaded = false;
    if (viewMode === "favorites") {
      showFavoritesView();
      return;
    }
    const nowFav = isFavorite(symbol);
    btn.classList.toggle("favorite", nowFav);
    btn.textContent = nowFav ? "★" : "☆";
    btn.setAttribute("aria-label", nowFav ? "Retirer des favoris" : "Ajouter aux favoris");
  });
  return btn;
}

function chartLinkEl(symbol) {
  return el("a", {
    class: "chart-link",
    href: `https://fr.tradingview.com/chart/?symbol=${encodeURIComponent(symbol)}USD`,
    target: "_blank",
    rel: "noopener noreferrer",
    title: "Ouvrir le graphique sur TradingView",
    onclick: (e) => e.stopPropagation(),
    textContent: "📈",
  });
}

function cardEl(entry) {
  const { result, trendAlert, levels, variations, supertrend, crossProximity } = entry;
  const { label: displayLabel, watchLevel } = resolveDisplayLabel(result.signal, result.close, levels);
  const { nearestSupport, nearestResistance } = nearestPair(levels, result.close);

  const supportColor = watchLevel === nearestSupport && displayLabel === "RENFORCER" ? GREEN : null;
  const resistanceColor = watchLevel === nearestResistance && displayLabel === "ALLEGER" ? AMBER : null;

  const header = el("div", { class: "card-header" }, [
    el("div", {}, [
      el("p", { class: "symbol" }, [
        el("span", { class: "rank", textContent: `#${result.rank}` }),
        ` ${result.symbol}`,
      ]),
      el("p", { class: "price", textContent: `${formatPrice(result.close)} ${result.quote}` }),
    ]),
    el("div", { class: "card-right-group" }, [starEl(result.symbol), chartLinkEl(result.symbol), badgeEl(displayLabel)]),
  ]);

  const rationale = el("p", { class: "rationale", textContent: result.rationale });

  const variationsRow = el("div", { class: "variations" }, [
    variationCell("Veille", variations.d1),
    variationCell("7 jours", variations.d7),
    variationCell("30 jours", variations.d30),
  ]);

  const children = [rationale, crossProximityEl(crossProximity), supertrendEl(supertrend)];

  if (displayLabel === "RENFORCER" && watchLevel) {
    children.push(
      el("p", {
        class: "rationale",
        textContent: `Prix proche d'un support (${watchLevel.horizon}) — zone d'opportunité pour ajouter à une position existante.`,
      })
    );
  } else if (displayLabel === "ALLEGER" && watchLevel) {
    children.push(
      el("p", {
        class: "rationale",
        textContent: `Prix proche d'une résistance (${watchLevel.horizon}) — zone de prudence, envisager de réduire l'exposition.`,
      })
    );
  }

  if (trendAlert) {
    children.push(
      el("div", { class: "alert-box", style: "background:#FCEBEB;color:#501313;" }, `⚠ ${trendAlert.rationale}`)
    );
  }

  children.push(variationsRow);
  children.push(levelBlock("Résistance", nearestResistance, result.close, resistanceColor, true));
  children.push(levelBlock("Support", nearestSupport, result.close, supportColor, false));

  if (result.signal === "ACHAT" || result.signal === "VENTE") {
    children.push(
      el("div", { class: "level-block bordered" }, [
        el("p", { class: "level-label", textContent: "Stop-loss / Take-profit" }),
        el("p", {
          class: "level-meta",
          textContent: `${formatPrice(result.stopLoss)} / ${formatPrice(result.takeProfit)}`,
        }),
      ])
    );
  }

  const summaryPanel = el("div", { class: "card-panel" }, children);
  const detailsPanel = el("div", { class: "card-panel", hidden: true }, detailsContent(entry));

  const chartPanel = el("div", { class: "card-panel", hidden: true });

  const tabs = {
    summary: el("button", { class: "card-tab active", type: "button", textContent: "Résumé" }),
    details: el("button", { class: "card-tab", type: "button", textContent: "Détails" }),
    chart: el("button", { class: "card-tab", type: "button", textContent: "Graphique" }),
  };
  const panels = { summary: summaryPanel, details: detailsPanel, chart: chartPanel };
  let chartBuilt = false;
  const selectTab = (name) => {
    Object.keys(panels).forEach((key) => {
      panels[key].hidden = key !== name;
      tabs[key].classList.toggle("active", key === name);
    });
    // Le graphique n'est construit (et ses bougies telechargees) qu'a la premiere ouverture.
    if (name === "chart" && !chartBuilt) {
      chartBuilt = true;
      chartPanel.appendChild(chartPanelEl(entry));
    }
    // Bloc on-chain (BTC): charge a la premiere ouverture de l'onglet Details.
    if (name === "details") {
      const holders = detailsPanel.querySelector(".holders-block");
      if (holders && holders.loadHolders) holders.loadHolders();
    }
  };
  Object.keys(tabs).forEach((key) => tabs[key].addEventListener("click", () => selectTab(key)));

  return el("div", { class: "card" }, [
    header,
    el("div", { class: "card-tabs" }, [tabs.summary, tabs.details, tabs.chart]),
    summaryPanel,
    detailsPanel,
    chartPanel,
  ]);
}

// --- Onglet "Détails" des fiches ---

const HORIZON_LABEL = { court_terme: "court terme", moyen_terme: "moyen terme", long_terme: "long terme" };

function signedPct(value) {
  return `${value >= 0 ? "+" : ""}${value.toFixed(1)}%`;
}

function kvCell(label, value, sub, color) {
  return el("div", { class: "kv" }, [
    el("p", { class: "kv-label", textContent: label }),
    el("p", { class: "kv-value", style: color ? `color:${color};` : "", textContent: value }),
    sub ? el("p", { class: "kv-sub", textContent: sub }) : null,
  ]);
}

function srTableEl(levels, currentPrice) {
  const resistances = [...(levels.resistance || [])].sort((a, b) => a.price - b.price);
  const supports = [...(levels.support || [])].sort((a, b) => b.price - a.price);
  if (resistances.length === 0 && supports.length === 0) {
    return el("p", { class: "detail-muted", textContent: "Aucun niveau détecté." });
  }

  const rowFor = (level, isResistance) => {
    const days = Math.floor((Date.now() - level.lastTouch) / (1000 * 3600 * 24));
    const distancePct = ((level.price - currentPrice) / currentPrice) * 100;
    return el("tr", {}, [
      el("td", {
        class: isResistance ? "sr-kind-r" : "sr-kind-s",
        textContent: `${isResistance ? "Résist." : "Support"} ${HORIZON_LABEL[level.horizon] || level.horizon}`,
      }),
      el("td", { textContent: formatPrice(level.price) }),
      el("td", { textContent: signedPct(distancePct) }),
      el("td", { textContent: String(level.touches) }),
      el("td", { textContent: `${days} j` }),
    ]);
  };

  const header = el("tr", {}, ["Niveau", "Prix", "Écart", "Touches", "Contact"].map((t) => el("th", { textContent: t })));
  const rows = [...resistances.map((l) => rowFor(l, true)), ...supports.map((l) => rowFor(l, false))];
  return el("div", { class: "sr-table-wrap" }, [
    el("table", { class: "sr-table" }, [el("thead", {}, [header]), el("tbody", {}, rows)]),
  ]);
}

function detailsContent(entry) {
  const { result, trendAlert, levels, supertrend, crossProximity, indicators } = entry;
  const sections = [];
  const title = (text) => el("p", { class: "detail-title", textContent: text });

  if (indicators) {
    const ranked = [
      ["prix", result.close],
      ["MM20", indicators.emaFast],
      ["MM50", indicators.emaSlow],
      ["MM200", indicators.emaTrend],
    ]
      .sort((a, b) => b[1] - a[1])
      .map((x) => x[0])
      .join(" > ");

    sections.push(title("Moyennes mobiles"));
    sections.push(
      el("div", { class: "kv-grid" }, [
        kvCell("MM20", formatPrice(indicators.emaFast)),
        kvCell("MM50", formatPrice(indicators.emaSlow)),
        kvCell("MM200", formatPrice(indicators.emaTrend)),
      ])
    );
    sections.push(el("p", { class: "structure-line", textContent: `Structure : ${ranked}` }));

    let crossStatus = "aucun croisement en approche";
    if (trendAlert) {
      crossStatus = trendAlert.type === "RETOURNEMENT_HAUSSIER" ? "golden cross confirmé aujourd'hui" : "death cross confirmé aujourd'hui";
    } else if (crossProximity) {
      const kind = crossProximity.pendingType === "golden" ? "golden cross" : "death cross";
      crossStatus = `${kind} ${crossProximity.level === "imminent" ? "imminent" : "en approche"}`;
    }
    const pastText =
      indicators.gapPctPast != null ? ` (${signedPct(indicators.gapPctPast)} il y a ${CONFIG.crossConvergenceLookback} j)` : "";
    sections.push(title("Golden / death cross"));
    sections.push(
      el("p", {
        class: "structure-line",
        textContent: `Statut : ${crossStatus} · écart MM50/MM200 : ${signedPct(indicators.gapPct)}${pastText} · seuils : proche < ${CONFIG.crossWarningPct}%, imminent < ${CONFIG.crossImminentPct}%`,
      })
    );

    sections.push(title("Momentum"));
    sections.push(
      el("div", { class: "kv-grid" }, [
        kvCell("RSI (14)", indicators.rsi.toFixed(1)),
        kvCell("MACD hist.", `${indicators.macdHist >= 0 ? "+" : ""}${formatPrice(indicators.macdHist)}`, null, indicators.macdHist >= 0 ? GREEN : RED),
        kvCell(
          "ADX (14)",
          indicators.adx.toFixed(1),
          `seuil ${CONFIG.adxTrendThreshold} — ${indicators.adx > CONFIG.adxTrendThreshold ? "tendance confirmée" : "pas de tendance"}`
        ),
      ])
    );

    sections.push(title("Volatilité & suivi"));
    sections.push(
      el("div", { class: "kv-grid" }, [
        kvCell("ATR (14)", formatPrice(indicators.atr), `${((indicators.atr / result.close) * 100).toFixed(1)}% du prix`),
        supertrend
          ? kvCell(
              "Supertrend",
              supertrend.direction === "HAUSSIER" ? "Haussier" : "Baissier",
              `depuis ${supertrend.daysInDirection} j${supertrend.flippedToday ? " · retournement aujourd'hui" : ""}`,
              supertrend.direction === "HAUSSIER" ? GREEN : RED
            )
          : kvCell("Supertrend", "—"),
        kvCell("Figure", result.pattern ? String(result.pattern) : "—", result.pattern ? null : "aucune active"),
      ])
    );
  }

  const confList = (names, cls) =>
    names.length
      ? el("ul", { class: "confluence-list" }, names.map((n) => el("li", {}, [el("span", { class: `dot ${cls}` }), n])))
      : el("p", { class: "detail-muted", textContent: "Aucun signal" });

  sections.push(title("Confluence détaillée"));
  sections.push(
    el("div", { class: "confluence-cols" }, [
      el("div", {}, [el("p", { class: "kv-label", textContent: "Haussier" }), confList(result.confirmationsBull || [], "bull")]),
      el("div", {}, [el("p", { class: "kv-label", textContent: "Baissier" }), confList(result.confirmationsBear || [], "bear")]),
    ])
  );

  if (result.symbol === "BTC") {
    sections.push(title("Détenteurs long terme (BTC)"));
    sections.push(holdersBlockEl());
  }

  sections.push(title("Support / résistance"));
  sections.push(srTableEl(levels, result.close));
  sections.push(
    el("p", {
      class: "detail-muted",
      textContent: "Horizons affichés selon la vue : Top 10/Favoris = long terme, listes 👍/👎 = moyen terme, recherche = les 3.",
    })
  );

  return sections;
}

function powerLawEl(info, quote = "USDT") {
  if (!info) return null;
  const pct = info.positionPct;
  let color;
  if (pct < 20) color = "#3B6D11";
  else if (pct < 45) color = "#639922";
  else if (pct < 65) color = GRAY;
  else if (pct < 85) color = AMBER;
  else color = RED;

  return el("div", { class: "powerlaw-box" }, [
    el("div", { class: "powerlaw-top" }, [
      el("span", { style: `font-weight:600;color:${color};`, textContent: `${info.label} — ${pct.toFixed(0)}% du corridor` }),
      el("span", { style: "color:#5F5E5A;", textContent: `exposant : ${POWER_LAW_PARAMS.n.toFixed(2)}` }),
    ]),
    el("div", { class: "powerlaw-bar" }, [el("div", { class: "powerlaw-marker", style: `left:${pct.toFixed(1)}%;` })]),
    el("div", { class: "powerlaw-labels" }, [
      el("span", { textContent: formatPrice(info.lowerBand) }),
      el("span", { textContent: `ligne centrale : ${formatPrice(info.centralPrice)}` }),
      el("span", { textContent: formatPrice(info.upperBand) }),
    ]),
    el("p", { class: "powerlaw-current", textContent: `Prix BTC actuel : ${formatPrice(info.currentPrice)} ${quote}` }),
  ]);
}

function renderMacro(fundamentals) {
  const row = document.getElementById("macro-row");
  row.innerHTML = "";
  row.appendChild(
    el("div", {
      class: "macro-chip",
      textContent:
        fundamentals.btcDominance !== null
          ? `Dominance BTC : ${fundamentals.btcDominance.toFixed(2)}%`
          : "Dominance BTC : indisponible",
    })
  );
  row.appendChild(
    el("div", {
      class: "macro-chip",
      textContent: fundamentals.fearGreed
        ? `Fear & Greed : ${fundamentals.fearGreed.value} (${fundamentals.fearGreed.classification})`
        : "Fear & Greed : indisponible",
    })
  );
}

function setStatus(text) {
  document.getElementById("status").textContent = text;
}

function renderCards(entries) {
  const container = document.getElementById("cards");
  container.innerHTML = "";
  entries.forEach((entry) => container.appendChild(cardEl(entry)));
}

// Page active: "market" (fiches/recherche/listes) ou "portfolio".
let currentPage = "market";

// Fiches par defaut (top 10) gardees en memoire pour un retour instantane
// quand la recherche est effacee, sans re-telecharger les donnees.
let defaultEntries = [];
let searchUniverseCache = null;

// viewMode: "default" (top 10), "favorites", "buyWatchlist", "sellWatchlist",
// ou "search" (aucun bouton actif). lastNonSearchView retient le mode a
// restaurer quand la recherche est effacee.
let viewMode = "default";
let lastNonSearchView = "default";

const FAVORITES_KEY = "signaltrade_favorites_v1";
const DEFAULT_FAVORITES = ["BTC", "ETH", "BNB", "SOL", "HYPE", "MORPHO"];

function loadFavorites() {
  const raw = localStorage.getItem(FAVORITES_KEY);
  if (raw) {
    try {
      return new Set(JSON.parse(raw));
    } catch (e) {
      // cache corrompu, on repart des favoris par defaut
    }
  }
  localStorage.setItem(FAVORITES_KEY, JSON.stringify(DEFAULT_FAVORITES));
  return new Set(DEFAULT_FAVORITES);
}

const favorites = loadFavorites();

function isFavorite(symbol) {
  return favorites.has(symbol);
}

function toggleFavorite(symbol) {
  if (favorites.has(symbol)) favorites.delete(symbol);
  else favorites.add(symbol);
  localStorage.setItem(FAVORITES_KEY, JSON.stringify(Array.from(favorites)));
}

// Fiches favoris gardees en memoire pour un retour instantane, invalidees
// des qu'un favori est ajoute/retire (favoriteEntriesLoaded = false).
let favoriteEntries = [];
let favoriteEntriesLoaded = false;

// Evaluation complete du top 100 (partagee entre les listes achat et vente,
// qui ne sont que deux tris opposes du meme jeu de resultats). Invalidee au
// clic sur "Actualiser".
let rankedEntries = [];
let rankedEntriesLoaded = false;
let rankedEntriesPromise = null;

// Score heuristique "favorable a l'achat/conservation": priorite au statut
// affiche (ACHAT > RENFORCER > neutre > ALLEGER > VENTE), puis a la
// confluence nette (haussier - baissier) et a l'ADX comme departage.
const BUY_LABEL_SCORE = { ACHAT: 4, RENFORCER: 3, CALME: 2, A_SURVEILLER: 2, ALLEGER: 1, VENTE: 0 };

function buyScore(entry) {
  const { result, levels } = entry;
  const { label } = resolveDisplayLabel(result.signal, result.close, levels);
  const categoryScore = BUY_LABEL_SCORE[label] ?? 2;
  const confluenceNet = result.confirmationsBull.length - result.confirmationsBear.length;
  return categoryScore * 100 + confluenceNet * 10 + result.adx * 0.1;
}

// Quels horizons de support/resistance calculer selon le contexte d'appel:
// - "long": vues de masse ou seul le long terme compte (Top 10, Favoris,
//   Portefeuille) - une requete supplementaire par actif, mais ce sont de
//   petites listes.
// - "medium": listes achat/vente (balayage du top 500) - aucune requete
//   supplementaire, le moyen terme est tranche depuis l'historique
//   journalier deja charge pour les indicateurs.
// - "all": actions ponctuelles sur un seul actif (recherche, formulaire
//   d'achat) - le cout des 2 requetes en plus est negligeable a cette
//   echelle.
const HORIZON_SETS = {
  long: ["long_terme"],
  medium: ["moyen_terme"],
  all: ["court_terme", "moyen_terme", "long_terme"],
};

async function buildHorizonData(watchlistEntry, dailyCandles, horizonKeys) {
  const horizonData = {};
  const fetches = [];

  for (const horizon of horizonKeys) {
    if (horizon === "moyen_terme") {
      const cfg = CONFIG.srHorizons.moyen_terme;
      horizonData.moyen_terme = { candles: dailyCandles.slice(-cfg.candles), window: cfg.window };
      continue;
    }
    fetches.push(
      fetchHorizonCandles(watchlistEntry, horizon)
        .then((candles) => {
          horizonData[horizon] = { candles, window: horizonWindowFor(watchlistEntry, horizon) };
        })
        .catch((e) => console.error(`${watchlistEntry.symbol} ${horizon}`, e))
    );
  }

  await Promise.all(fetches);
  return horizonData;
}

async function processSymbol(watchlistEntry, horizonSet = "medium") {
  const candles = await fetchCandles(watchlistEntry);
  if (candles.length <= CONFIG.warmupPeriod) return null;

  let result = evaluate(watchlistEntry.symbol, candles);
  result.quote = watchlistEntry.quote;
  result.venue = watchlistEntry.venue;
  result.rank = watchlistEntry.rank;
  result = applyRiskManagement(result);

  const data = computeIndicators(candles);
  const trendAlert = detectTrendReversalAt(data, data.length - 1);
  const crossProximity = crossProximityStatus(data, data.length - 1);
  const supertrend = supertrendStatus(candles);
  const variations = computeVariations(candles);

  const horizonData = await buildHorizonData(watchlistEntry, candles, HORIZON_SETS[horizonSet] || HORIZON_SETS.medium);
  const levels = analyzeSymbol(result.close, horizonData);

  // Valeurs brutes de la derniere bougie, pour l'onglet "Details" des fiches.
  const lastRow = data[data.length - 1];
  const pastRow = data[data.length - 1 - CONFIG.crossConvergenceLookback];
  const gapOf = (row) => ((row.emaSlow - row.emaTrend) / row.emaTrend) * 100;
  const indicators = {
    emaFast: lastRow.emaFast,
    emaSlow: lastRow.emaSlow,
    emaTrend: lastRow.emaTrend,
    rsi: lastRow.rsi,
    macdHist: lastRow.macdHist,
    adx: lastRow.adx,
    atr: lastRow.atr,
    gapPct: gapOf(lastRow),
    gapPctPast: pastRow ? gapOf(pastRow) : null,
  };

  return { result, trendAlert, crossProximity, supertrend, levels, variations, indicators, source: watchlistEntry };
}

// Notification navigateur locale pour l'alerte precoce de croisement, sur
// le meme principe que les notifications de stop-loss (portfolio.js):
// declenchee uniquement quand la severite empire (rien -> proche ->
// imminent) par rapport a la derniere notification envoyee pour ce
// symbole, pour ne pas spammer tant que la situation ne change pas.
const CROSS_SEVERITY = { proche: 1, imminent: 2 };
const NOTIFIED_CROSS_KEY = "signaltrade_notified_cross_v1";

function loadNotifiedCross() {
  try {
    return JSON.parse(localStorage.getItem(NOTIFIED_CROSS_KEY)) || {};
  } catch (e) {
    return {};
  }
}
let notifiedCross = loadNotifiedCross();

// Affiche une notification systeme. Chrome sur Android interdit
// "new Notification()" (il exige le service worker), d'ou le passage par
// registration.showNotification(), avec repli sur le constructeur ailleurs.
async function showLocalNotification(title, options) {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  try {
    if ("serviceWorker" in navigator) {
      const registration = await navigator.serviceWorker.getRegistration();
      if (registration) {
        await registration.showNotification(title, options);
        return;
      }
    }
    new Notification(title, options);
  } catch (e) {
    console.error("notification", e);
  }
}

function maybeNotifyCross(symbol, cp) {
  const severity = cp ? CROSS_SEVERITY[cp.level] ?? 0 : 0;
  const prevSeverity = notifiedCross[symbol] ?? 0;

  if (severity > 0 && severity > prevSeverity) {
    const label = cp.pendingType === "golden" ? "Golden cross" : "Death cross";
    const title = cp.level === "imminent" ? `${label} imminent : ${symbol}` : `${label} en approche : ${symbol}`;
    const sign = cp.gapPct >= 0 ? "+" : "";
    showLocalNotification(title, { body: `Écart MM50/MM200 : ${sign}${cp.gapPct.toFixed(1)}%.`, tag: `cross-${symbol}` });
  }

  notifiedCross[symbol] = severity;
  localStorage.setItem(NOTIFIED_CROSS_KEY, JSON.stringify(notifiedCross));
}

// Extension optionnelle (desactivee par defaut) des alertes de croisement
// a l'ensemble du top 100, en plus des favoris/portefeuille toujours
// verifies. Plus lourd (100 actifs a analyser) donc laisse au choix de
// l'utilisateur plutot qu'active d'office.
const NOTIFY_TOP100_KEY = "signaltrade_notify_top100";

function isTop100CrossNotifyEnabled() {
  return localStorage.getItem(NOTIFY_TOP100_KEY) === "true";
}

async function checkTop100CrossNotifications() {
  if (!isTop100CrossNotifyEnabled()) return;
  try {
    const universe = await getWatchlist(100);
    const concurrency = 10;
    for (let i = 0; i < universe.length; i += concurrency) {
      const batch = universe.slice(i, i + concurrency);
      await Promise.all(
        batch.map(async (watchlistEntry) => {
          try {
            const candles = await fetchCandles(watchlistEntry);
            if (candles.length <= CONFIG.warmupPeriod) return;
            const data = computeIndicators(candles);
            maybeNotifyCross(watchlistEntry.symbol, crossProximityStatus(data, data.length - 1));
          } catch (e) {
            console.error(watchlistEntry.symbol, e);
          }
        })
      );
    }
  } catch (e) {
    console.error("checkTop100CrossNotifications", e);
  }
}

async function loadApp() {
  setStatus("Chargement…");
  defaultEntries = [];
  const cardsContainer = document.getElementById("cards");
  cardsContainer.innerHTML = "";

  let watchlist;
  try {
    watchlist = await getWatchlist(CONFIG.watchlistSize);
  } catch (e) {
    setStatus("Erreur: impossible de récupérer la liste des actifs (" + e.message + ")");
    return;
  }

  fetchFundamentals().then(renderMacro);

  let btcPowerLawRendered = false;
  let done = 0;

  for (const watchlistEntry of watchlist) {
    setStatus(`Chargement… (${done + 1}/${watchlist.length}) ${watchlistEntry.symbol}`);
    try {
      const entry = await processSymbol(watchlistEntry, "long");
      if (!entry) continue;

      if (!btcPowerLawRendered && watchlistEntry.symbol === "BTC") {
        const powerLawInfo = corridorPosition(entry.result.close);
        const container = document.getElementById("powerlaw-container");
        container.innerHTML = "";
        const node = powerLawEl(powerLawInfo, watchlistEntry.quote);
        if (node) container.appendChild(node);
        btcPowerLawRendered = true;
      }

      defaultEntries.push(entry);
      if (viewMode === "default") cardsContainer.appendChild(cardEl(entry));
    } catch (e) {
      console.error(watchlistEntry.symbol, e);
    }
    done++;
  }

  if (viewMode === "default") {
    setStatus(`Mis à jour à ${new Date().toLocaleTimeString("fr-FR")}`);
  }
}

// --- Bascule Top 10 / Favoris / Recherche ---

function updateViewButtons() {
  document.getElementById("view-default-btn").classList.toggle("active", viewMode === "default");
  document.getElementById("view-favorites-btn").classList.toggle("active", viewMode === "favorites");
  document.getElementById("view-buy-btn").classList.toggle("active", viewMode === "buyWatchlist");
  document.getElementById("view-sell-btn").classList.toggle("active", viewMode === "sellWatchlist");
}

function showDefaultView() {
  viewMode = "default";
  lastNonSearchView = "default";
  updateViewButtons();
  renderCards(defaultEntries);
  setStatus(`Mis à jour à ${new Date().toLocaleTimeString("fr-FR")}`);
}

async function ensureFavoriteEntries() {
  if (favoriteEntriesLoaded) return favoriteEntries;
  const universe = await getSearchUniverse();
  const favWatchlist = universe.filter((entry) => favorites.has(entry.symbol));
  const results = [];
  for (const watchlistEntry of favWatchlist) {
    try {
      const entry = await processSymbol(watchlistEntry, "long");
      if (entry) {
        results.push(entry);
        maybeNotifyCross(entry.result.symbol, entry.crossProximity);
      }
    } catch (e) {
      console.error(watchlistEntry.symbol, e);
    }
  }
  results.sort((a, b) => a.result.rank - b.result.rank);
  favoriteEntries = results;
  favoriteEntriesLoaded = true;
  return favoriteEntries;
}

async function showFavoritesView() {
  viewMode = "favorites";
  lastNonSearchView = "favorites";
  updateViewButtons();

  if (favoriteEntriesLoaded) {
    renderCards(favoriteEntries);
    setStatus(`Favoris — ${favoriteEntries.length} actif(s)`);
    return;
  }

  setStatus("Chargement des favoris…");
  document.getElementById("cards").innerHTML = "";
  const results = await ensureFavoriteEntries();
  if (viewMode === "favorites") {
    renderCards(results);
    setStatus(`Favoris — ${results.length} actif(s)`);
  }
}

// --- Listes de surveillance achat/vente (top 10 sur l'ensemble du top 500) ---

async function ensureRankedEntries() {
  if (rankedEntriesLoaded) return rankedEntries;
  if (rankedEntriesPromise) return rankedEntriesPromise;

  rankedEntriesPromise = (async () => {
    const universe = await getSearchUniverse();
    const results = [];
    const concurrency = 10;
    let done = 0;
    for (let i = 0; i < universe.length; i += concurrency) {
      const batch = universe.slice(i, i + concurrency);
      const batchResults = await Promise.all(
        batch.map(async (watchlistEntry) => {
          try {
            return await processSymbol(watchlistEntry, "medium");
          } catch (e) {
            console.error(watchlistEntry.symbol, e);
            return null;
          }
        })
      );
      batchResults.forEach((entry) => entry && results.push(entry));
      done += batch.length;
      if (viewMode === "buyWatchlist" || viewMode === "sellWatchlist") {
        setStatus(`Analyse en cours… (${Math.min(done, universe.length)}/${universe.length})`);
      }
    }
    rankedEntries = results;
    rankedEntriesLoaded = true;
    return results;
  })();

  const results = await rankedEntriesPromise;
  rankedEntriesPromise = null;
  return results;
}

// Priorite absolue aux vraies alertes (signal ACHAT/VENTE, avec
// stop-loss/take-profit affiches sur la fiche) avant tout depart par score:
// une alerte active passe toujours devant un simple Renforcer/Alleger, quel
// que soit l'ecart de confluence ou d'ADX entre les deux.
function renderRankedList(kind) {
  const activeSignal = kind === "buy" ? "ACHAT" : "VENTE";
  const sorted = [...rankedEntries].sort((a, b) => {
    const aActive = a.result.signal === activeSignal ? 1 : 0;
    const bActive = b.result.signal === activeSignal ? 1 : 0;
    if (aActive !== bActive) return bActive - aActive;
    return kind === "buy" ? buyScore(b) - buyScore(a) : buyScore(a) - buyScore(b);
  });
  const top10 = sorted.slice(0, 10);
  renderCards(top10);
  setStatus(kind === "buy" ? `Top 10 achat/conservation — ${top10.length} actif(s)` : `Top 10 vente prioritaire — ${top10.length} actif(s)`);
}

async function showBuyWatchlistView() {
  viewMode = "buyWatchlist";
  lastNonSearchView = "buyWatchlist";
  updateViewButtons();

  if (rankedEntriesLoaded) {
    renderRankedList("buy");
    return;
  }
  setStatus("Analyse en cours…");
  document.getElementById("cards").innerHTML = "";
  await ensureRankedEntries();
  if (viewMode === "buyWatchlist") renderRankedList("buy");
}

async function showSellWatchlistView() {
  viewMode = "sellWatchlist";
  lastNonSearchView = "sellWatchlist";
  updateViewButtons();

  if (rankedEntriesLoaded) {
    renderRankedList("sell");
    return;
  }
  setStatus("Analyse en cours…");
  document.getElementById("cards").innerHTML = "";
  await ensureRankedEntries();
  if (viewMode === "sellWatchlist") renderRankedList("sell");
}

// --- Recherche (top 500, une seule fiche affichee a la selection) ---

const SEARCH_UNIVERSE_SIZE = 500;

async function getSearchUniverse() {
  if (!searchUniverseCache) {
    searchUniverseCache = await getWatchlist(SEARCH_UNIVERSE_SIZE);
  }
  return searchUniverseCache;
}

function showSuggestions(matches) {
  const box = document.getElementById("search-suggestions");
  box.innerHTML = "";
  if (matches.length === 0) {
    box.appendChild(el("div", { class: "suggestion-empty", textContent: "Aucun résultat dans le top 500." }));
    box.style.display = "block";
    return;
  }
  matches.slice(0, 8).forEach((watchlistEntry) => {
    const item = el("div", { class: "suggestion-item" }, [
      el("span", { class: "rank", textContent: `#${watchlistEntry.rank}` }),
      ` ${watchlistEntry.symbol}`,
    ]);
    item.addEventListener("click", () => selectSearchSymbol(watchlistEntry));
    box.appendChild(item);
  });
  box.style.display = "block";
}

function hideSuggestions() {
  document.getElementById("search-suggestions").style.display = "none";
}

async function selectSearchSymbol(watchlistEntry) {
  const display = watchlistEntry.symbol;
  document.getElementById("search-input").value = display;
  hideSuggestions();
  document.getElementById("search-clear").style.display = "block";
  viewMode = "search";
  updateViewButtons();

  setStatus(`Chargement de ${display}…`);
  document.getElementById("cards").innerHTML = "";
  try {
    const entry = await processSymbol(watchlistEntry, "all");
    if (entry) {
      renderCards([entry]);
      setStatus(`Résultat pour ${display}`);
    } else {
      setStatus(`Historique insuffisant pour ${display}`);
    }
  } catch (e) {
    setStatus(`Erreur: ${e.message}`);
  }
}

const VIEW_SHOWERS = {
  default: showDefaultView,
  favorites: showFavoritesView,
  buyWatchlist: showBuyWatchlistView,
  sellWatchlist: showSellWatchlistView,
};

function clearSearch() {
  document.getElementById("search-input").value = "";
  document.getElementById("search-clear").style.display = "none";
  hideSuggestions();
  (VIEW_SHOWERS[lastNonSearchView] || showDefaultView)();
}

function switchPage(page) {
  currentPage = page;
  document.getElementById("tab-market-btn").classList.toggle("active", page === "market");
  document.getElementById("tab-portfolio-btn").classList.toggle("active", page === "portfolio");
  document.getElementById("market-controls").style.display = page === "market" ? "" : "none";
  document.getElementById("market-page").style.display = page === "market" ? "" : "none";
  document.getElementById("portfolio-page").style.display = page === "portfolio" ? "" : "none";
  document.getElementById("portfolio-actions").style.display = page === "portfolio" ? "flex" : "none";
  document.body.classList.toggle("has-trade-bar", page === "portfolio");
  if (page === "portfolio") {
    maybeShowRestorePrompt();
    renderPortfolioPage();
  }
}

// --- Menu et notices d'aide ---

const INFO_CONTENT = {
  levels: {
    title: "Détection des niveaux",
    bodyHtml: `
      <p>Un niveau de support ou de résistance est repéré sur les <strong>clôtures</strong> des bougies (jamais les mèches, pour éviter les faux niveaux causés par une mèche de flash crash). Les pivots trouvés à moins de 2% les uns des autres sont regroupés en un seul niveau.</p>
      <h3>Trois horizons, trois granularités</h3>
      <ul>
        <li><strong>Court terme</strong> : 2 semaines, bougies de 4h</li>
        <li><strong>Moyen terme</strong> : 3 mois, bougies journalières</li>
        <li><strong>Long terme</strong> : 5 ans, bougies mensuelles (15 jours pour les actifs servis par Kraken, qui n'a pas de granularité mensuelle)</li>
      </ul>
      <h3>Où chaque horizon est utilisé</h3>
      <ul>
        <li><strong>Top 10, Favoris, Portefeuille</strong> : long terme seul</li>
        <li><strong>Listes Achat / Vente</strong> : moyen terme seul (aucune requête réseau supplémentaire)</li>
        <li><strong>Recherche, formulaire Achat/Vente</strong> : les 3 horizons combinés</li>
      </ul>
    `,
  },
};

function openInfoModal(key) {
  const content = INFO_CONTENT[key];
  document.getElementById("info-modal-title").textContent = content.title;
  document.getElementById("info-modal-body").innerHTML = content.bodyHtml;
  document.getElementById("info-modal").style.display = "flex";
}

function closeInfoModal() {
  document.getElementById("info-modal").style.display = "none";
}

document.addEventListener("DOMContentLoaded", () => {
  loadApp();
  checkPortfolioAlertsInBackground();
  ensureFavoriteEntries().catch((e) => console.error("ensureFavoriteEntries (verification en arriere-plan)", e));
  checkTop100CrossNotifications();

  // Alertes SL/TP: reverification toutes les 5 minutes tant que l'appli est
  // ouverte, et au retour sur l'appli (telephone deverrouille, onglet
  // reaffiche). Pas de verification appli fermee: il n'y a pas de serveur.
  setInterval(checkPortfolioAlertsInBackground, 5 * 60 * 1000);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") checkPortfolioAlertsInBackground();
  });

  const notifyTop100Toggle = document.getElementById("notify-top100-toggle");
  notifyTop100Toggle.checked = isTop100CrossNotifyEnabled();
  notifyTop100Toggle.addEventListener("change", (e) => {
    localStorage.setItem(NOTIFY_TOP100_KEY, e.target.checked ? "true" : "false");
    if (e.target.checked) checkTop100CrossNotifications();
  });

  document.getElementById("tab-market-btn").addEventListener("click", () => switchPage("market"));
  document.getElementById("tab-portfolio-btn").addEventListener("click", () => switchPage("portfolio"));

  document.getElementById("refresh-btn").addEventListener("click", () => {
    if (currentPage === "portfolio") {
      renderPortfolioPage();
      return;
    }
    favoriteEntriesLoaded = false;
    rankedEntriesLoaded = false;
    if (viewMode === "favorites") showFavoritesView();
    else if (viewMode === "buyWatchlist") showBuyWatchlistView();
    else if (viewMode === "sellWatchlist") showSellWatchlistView();
    else loadApp();
  });

  function switchView(showFn) {
    document.getElementById("search-input").value = "";
    document.getElementById("search-clear").style.display = "none";
    hideSuggestions();
    showFn();
  }
  document.getElementById("view-default-btn").addEventListener("click", () => switchView(showDefaultView));
  document.getElementById("view-favorites-btn").addEventListener("click", () => switchView(showFavoritesView));
  document.getElementById("view-buy-btn").addEventListener("click", () => switchView(showBuyWatchlistView));
  document.getElementById("view-sell-btn").addEventListener("click", () => switchView(showSellWatchlistView));

  const searchInput = document.getElementById("search-input");
  const searchClear = document.getElementById("search-clear");

  searchInput.addEventListener("input", async (e) => {
    const query = e.target.value.trim().toUpperCase();
    searchClear.style.display = query ? "block" : "none";

    if (!query) {
      clearSearch();
      return;
    }

    viewMode = "search";
    updateViewButtons();

    const universe = await getSearchUniverse();
    const matches = universe.filter((watchlistEntry) => watchlistEntry.symbol.includes(query));
    showSuggestions(matches);
  });

  searchInput.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    const box = document.getElementById("search-suggestions");
    const first = box.querySelector(".suggestion-item");
    if (first) first.click();
  });

  searchClear.addEventListener("click", clearSearch);

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".search-wrap")) hideSuggestions();
    if (!e.target.closest(".menu-wrap")) document.getElementById("menu-dropdown").style.display = "none";
  });

  document.getElementById("menu-btn").addEventListener("click", (e) => {
    e.stopPropagation();
    const dropdown = document.getElementById("menu-dropdown");
    dropdown.style.display = dropdown.style.display === "block" ? "none" : "block";
  });
  document.getElementById("menu-item-levels").addEventListener("click", () => {
    document.getElementById("menu-dropdown").style.display = "none";
    openInfoModal("levels");
  });
  document.getElementById("info-close-btn").addEventListener("click", closeInfoModal);
  document.getElementById("info-modal").addEventListener("click", (e) => {
    if (e.target.id === "info-modal") closeInfoModal();
  });

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("service-worker.js").catch(() => {});
  }
});
