// Backtest point-in-time des niveaux de support/resistance: lignes (modele
// actuel de l'appli) contre zones, avec un niveau aleatoire comme reference.
//
// Usage: node tools/backtest-levels.js
//
// Principe
// - Le code teste est celui de l'appli (pwa/js/config.js, indicators.js,
//   supportResistance.js), charge tel quel dans un contexte vm.
// - A chaque date de "snapshot", les niveaux sont calcules avec les seules
//   bougies deja connues (aucune donnee future), sur la meme fenetre et la
//   meme granularite que l'appli.
// - Evenement: le niveau est teste par le prix dans les S bougies suivantes
//   (premier contact). Resultat: a partir du point de contact, le prix atteint
//   +R dans le sens du rebond (gain) ou -R a travers le niveau (perte) dans les
//   M bougies suivantes. R = k x ATR relatif de la granularite. Si les deux sont
//   touches dans la meme bougie, on compte une perte (hypothese defavorable).
// - Reference: niveaux fictifs du meme cote, a une distance du cours tiree
//   entre 0,5x et 1,5x celle des vrais niveaux, evalues avec la meme regle.
//   Un niveau sans valeur predictive donne ~50% de gains parmi les cas resolus.
//
// Donnees: klines publics Binance (cache local dans le dossier temporaire).

const fs = require("fs");
const os = require("os");
const path = require("path");
const vm = require("vm");

const PWA_JS = path.join(__dirname, "..", "pwa", "js");
const ctx = vm.createContext({});
for (const f of ["config.js", "indicators.js", "supportResistance.js"]) {
  vm.runInContext(fs.readFileSync(path.join(PWA_JS, f), "utf8"), ctx, { filename: f });
}
const { analyzeHorizonDetailed, buildZones, relativeAtr, lastFinite } = ctx;
const CONFIG = vm.runInContext("CONFIG", ctx);

const PAIRS = [
  "BTC", "ETH", "BNB", "XRP", "SOL", "ADA", "DOGE", "TRX", "LINK", "AVAX", "DOT", "LTC", "BCH",
  "ATOM", "UNI", "NEAR", "XLM", "ETC", "FIL", "AAVE", "ALGO", "VET", "ICP", "HBAR",
].map((s) => `${s}USDT`);

// N = bougies analysees, window = fenetre des pivots (comme l'appli),
// S = bougies pour qu'un niveau soit teste, M = bougies pour conclure.
const TIMEFRAMES = {
  h4: { interval: "4h", pages: 3, N: CONFIG.srHorizons.court_terme.candles, window: CONFIG.srHorizons.court_terme.window, horizon: "court_terme", S: 12, M: 12 },
  day: { interval: "1d", pages: 2, N: CONFIG.srHorizons.moyen_terme.candles, window: CONFIG.srHorizons.moyen_terme.window, horizon: "moyen_terme", S: 10, M: 10 },
  month: { interval: "1M", pages: 1, N: CONFIG.srHorizons.long_terme.candles, window: CONFIG.srHorizons.long_terme.window, horizon: "long_terme", S: 3, M: 3 },
};
const R_MULTIPLIERS = [0.5, 1];

// --- Donnees ---

const CACHE_DIR = path.join(os.tmpdir(), "signaltrade-backtest-cache");
fs.mkdirSync(CACHE_DIR, { recursive: true });

async function fetchKlines(pair, interval, pages) {
  const file = path.join(CACHE_DIR, `${pair}_${interval}_${pages}.json`);
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, "utf8"));
  let end = Date.now();
  let out = [];
  for (let p = 0; p < pages; p++) {
    const resp = await fetch(`https://api.binance.com/api/v3/klines?symbol=${pair}&interval=${interval}&limit=1000&endTime=${end}`);
    const raw = await resp.json();
    if (!Array.isArray(raw) || raw.length === 0) break;
    out = raw.concat(out);
    end = raw[0][0] - 1;
    if (raw.length < 1000) break;
  }
  const candles = out.slice(0, -1).map((k) => ({
    time: k[0], open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5],
  })); // la derniere bougie est en cours: on l'ecarte
  fs.writeFileSync(file, JSON.stringify(candles));
  return candles;
}

// --- Evaluation d'un evenement ---

// side "S": le cours est au-dessus du niveau et le descend (rebond attendu a la hausse).
// side "R": le cours est sous le niveau et le monte (rebond attendu a la baisse).
function evaluate(c, t, side, entry, R, S, M) {
  const sign = side === "S" ? 1 : -1;
  const target = entry + sign * R;
  const stop = entry - sign * R;
  const hitTarget = (k) => (side === "S" ? k.high >= target : k.low <= target);
  const hitStop = (k) => (side === "S" ? k.low <= stop : k.high >= stop);
  for (let j = t + 1; j <= Math.min(t + S, c.length - 1); j++) {
    const k = c[j];
    const touched = side === "S" ? k.low <= entry : k.high >= entry;
    if (!touched) continue;
    // Mesure independante de la regle gain/perte: rendement dans le sens du
    // rebond, M bougies apres le contact, en unites de R (cloture a j+M).
    const end = c[Math.min(j + M, c.length - 1)].close;
    const fwd = (sign * (end - entry)) / R;
    if (hitStop(k)) return { outcome: "loss", fwd }; // la meche traverse deja le stop
    for (let m = j + 1; m <= Math.min(j + M, c.length - 1); m++) {
      const km = c[m];
      if (hitStop(km)) return { outcome: "loss", fwd }; // perte prioritaire si les deux dans la meme bougie
      if (hitTarget(km)) return { outcome: "win", fwd };
    }
    return { outcome: "timeout", fwd };
  }
  return { outcome: "none", fwd: null };
}

// --- Statistiques ---

function wilson(wins, n) {
  if (n === 0) return [NaN, NaN];
  const z = 1.96;
  const p = wins / n;
  const d = 1 + (z * z) / n;
  const centre = (p + (z * z) / (2 * n)) / d;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [centre - half, centre + half];
}

function mulberry32(seed) {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function newBucket() {
  return { candidates: 0, win: 0, loss: 0, timeout: 0, none: 0, fwdN: 0, fwdSum: 0, fwdSq: 0 };
}
function add(bucket, { outcome, fwd }) {
  bucket.candidates++;
  bucket[outcome]++;
  if (fwd !== null) {
    bucket.fwdN++;
    bucket.fwdSum += fwd;
    bucket.fwdSq += fwd * fwd;
  }
}
function summarize(b) {
  const touched = b.win + b.loss + b.timeout;
  const resolved = b.win + b.loss;
  const [lo, hi] = wilson(b.win, resolved);
  return {
    candidates: b.candidates,
    touched,
    touchRate: b.candidates ? touched / b.candidates : NaN,
    resolved,
    winRate: resolved ? b.win / resolved : NaN,
    ci: [lo, hi],
    timeoutRate: touched ? b.timeout / touched : NaN,
    expectancyR: touched ? (b.win - b.loss) / touched : NaN,
    fwdMean: b.fwdN ? b.fwdSum / b.fwdN : NaN,
    fwdSe: b.fwdN > 1 ? Math.sqrt((b.fwdSq / b.fwdN - (b.fwdSum / b.fwdN) ** 2) / b.fwdN) : NaN,
  };
}

// --- Boucle principale ---

async function main() {
  const rand = mulberry32(42);
  const results = {}; // [tf][R][model] -> bucket

  for (const [tfName, tf] of Object.entries(TIMEFRAMES)) {
    results[tfName] = {};
    for (const rm of R_MULTIPLIERS) results[tfName][rm] = {};
    let series = 0;
    let snapshots = 0;

    for (const pair of PAIRS) {
      let c;
      try {
        c = await fetchKlines(pair, tf.interval, tf.pages);
      } catch (e) {
        console.error(`${pair} ${tf.interval}: ${e.message}`);
        continue;
      }
      if (c.length < tf.N + tf.S + tf.M + 1) continue;
      series++;

      for (let t = tf.N - 1; t + tf.S + tf.M < c.length; t += tf.S) {
        const slice = c.slice(t - tf.N + 1, t + 1);
        const price = slice[slice.length - 1].close;
        const relAtr = lastFinite(relativeAtr(slice, CONFIG.atrPeriod));
        if (!(relAtr > 0)) continue;
        snapshots++;

        const lines = analyzeHorizonDetailed(slice, tf.window, tf.horizon);
        const zones = buildZones(slice, tf.window, tf.horizon);

        const models = {
          lines_active: lines.levels.filter((l) => l.active).map((l) => ({ side: l.kind === "support" ? "S" : "R", entry: l.price, touches: l.touches })),
          lines_all: lines.levels.filter((l) => l.price !== price).map((l) => ({ side: l.price < price ? "S" : "R", entry: l.price, touches: l.touches })),
          zones_edge: zones.levels.filter((z) => z.role !== "contested").map((z) => ({ side: z.role === "support" ? "S" : "R", entry: z.role === "support" ? z.high : z.low, touches: z.touches })),
          zones_center: zones.levels.filter((z) => z.role !== "contested").map((z) => ({ side: z.role === "support" ? "S" : "R", entry: z.price, touches: z.touches })),
          random: lines.levels
            .filter((l) => l.price !== price)
            .map((l) => {
              const d = Math.abs(l.price - price) / price;
              const dd = d * (0.5 + rand());
              const side = l.price < price ? "S" : "R";
              return { side, entry: side === "S" ? price * (1 - dd) : price * (1 + dd), touches: 1 };
            }),
        };

        for (const rm of R_MULTIPLIERS) {
          for (const [model, evs] of Object.entries(models)) {
            for (const ev of evs) {
              const R = rm * relAtr * ev.entry;
              const outcome = evaluate(c, t, ev.side, ev.entry, R, tf.S, tf.M);
              const bucketKeys = [model];
              if (model !== "random") bucketKeys.push(`${model}|${ev.touches >= 2 ? "2+" : "1"} contact(s)`);
              for (const key of bucketKeys) {
                results[tfName][rm][key] = results[tfName][rm][key] || newBucket();
                add(results[tfName][rm][key], outcome);
              }
            }
          }
        }
      }
    }
    console.log(`\n=== ${tfName} (${tf.interval}): ${series} series, ${snapshots} snapshots, test ${tf.S} bougies, conclusion ${tf.M} bougies ===`);
    for (const rm of R_MULTIPLIERS) {
      console.log(`\n  R = ${rm} x ATR relatif`);
      console.log("  " + ["modele".padEnd(28), "niveaux", "testes", "taux", "resolus", "gagnants", "IC95%", "timeout", "esperance(R)", "rdt fwd(R) +-ES"].join("  "));
      for (const [key, bucket] of Object.entries(results[tfName][rm]).sort()) {
        const s = summarize(bucket);
        console.log(
          "  " +
            [
              key.padEnd(28),
              String(s.candidates).padStart(7),
              String(s.touched).padStart(6),
              (s.touchRate * 100).toFixed(0).padStart(3) + "%",
              String(s.resolved).padStart(7),
              (s.winRate * 100).toFixed(1).padStart(7) + "%",
              `[${(s.ci[0] * 100).toFixed(0)}-${(s.ci[1] * 100).toFixed(0)}]`.padStart(8),
              (s.timeoutRate * 100).toFixed(0).padStart(5) + "%",
              s.expectancyR.toFixed(3).padStart(10),
              `${s.fwdMean.toFixed(3)} +-${(1.96 * s.fwdSe).toFixed(3)}`.padStart(18),
            ].join("  ")
        );
      }
    }
  }
  fs.writeFileSync(path.join(CACHE_DIR, "results.json"), JSON.stringify(results, null, 1));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
