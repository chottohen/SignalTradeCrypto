// Port de config.py : tous les parametres du systeme, cote client.
const CONFIG = {
  watchlistSize: 10,
  timeframe: "1d",
  // Historique journalier charge pour les indicateurs. L'EMA200 est amorcee
  // sur la premiere bougie: avec 250 jours cette amorce pesait encore ~8% et
  // decalait la MM200 de 2 a 4%; a 600 jours elle ne pese plus que ~0,3%.
  candlesHistory: 600,
  chartDailyCandles: 250, // bougies affichees sur le graphique journalier

  capitalTotal: 10000.0,
  riskPerTradePct: 0.01,
  maxExposurePerAssetPct: 0.20,

  emaFast: 20,
  emaSlow: 50,
  emaTrend: 200,
  warmupPeriod: 210, // emaTrend + 10

  rsiPeriod: 14,
  macdFast: 12,
  macdSlow: 26,
  macdSignal: 9,

  adxPeriod: 14,
  adxTrendThreshold: 20,

  atrPeriod: 14,
  atrStopMultiplier: 1.5,
  takeProfitRR: 2.0,

  minConfirmations: 2,

  srTolerancePct: 0.02,
  srLevelsPerSide: 2,
  // Modele "zones" (graphique des fiches): ecart maximal entre pivots d'une
  // meme zone, en multiple de l'ATR relatif (en % du prix) de la granularite
  // affichee. 0.3 donne ~1% en 4h, ~2.3% en journalier (proche des 2% du
  // modele actuel) et ~12% en mensuel sur le marche actuel.
  srZoneAtrMultiplier: 0.3,
  // Sommets de cycle ("ATH anciens"): un record historique compte s'il est
  // suivi d'une baisse d'au moins ce pourcentage avant d'etre depasse.
  athDrawdownPct: 0.4,

  // Bloc "detenteurs long terme" (BTC, source BGeometrics gratuite: 15
  // requetes/jour). Cache de 24 h, fenetre de 120 jours demandee.
  holdersCacheHours: 24,
  holdersWindowDays: 120,
  // Rapport profits/pertes realises a partir duquel un cote est dit dominant.
  holdersBalanceRatio: 1.5,

  // Une granularite de bougies dediee par horizon plutot qu'une seule
  // fenetre journaliere tranchee en trois: plus juste (un support long
  // terme n'a pas de sens lu sur un graphique journalier) et ca evite le
  // plafond de l'API Kraken (~720 bougies journalieres max, insuffisant
  // pour 5 ans). "moyen_terme" n'a pas de champ interval/candles: il est
  // obtenu en tranchant l'historique journalier deja charge pour les
  // indicateurs, sans requete dediee.
  srHorizons: {
    court_terme: { interval: "4h", candles: 84, window: 3 }, // 2 semaines
    moyen_terme: { candles: 90, window: 5 }, // 3 mois, tranche du journalier existant
    long_terme: {
      interval: "1M",
      candles: 60, // 5 ans en mensuel (Binance/Hyperliquid)
      window: 2,
      krakenInterval: "15d", // Kraken ne supporte pas le mensuel calendaire
      krakenCandles: 121, // 5 ans en bougies de 15 jours
      krakenWindow: 4,
    },
  },

  supertrendPeriod: 10,
  supertrendMultiplier: 2.0,

  // Alerte precoce golden/death cross: ecart MM50/MM200 en % de la MM200.
  // "proche" sous crossWarningPct, "imminent" sous crossImminentPct, dans
  // les deux cas seulement si l'ecart s'est resserre sur les
  // crossConvergenceLookback derniers jours (evite les faux positifs ou
  // les deux moyennes stagnent proches sans converger).
  crossWarningPct: 2,
  crossImminentPct: 0.5,
  crossConvergenceLookback: 5,
};

// Loi de puissance BTC: parametres pre-calcules hors-ligne (power_law.py),
// car blockchain.info (source de l'historique complet) n'autorise pas les
// appels CORS depuis un navigateur. Seul le prix BTC en direct (Binance,
// CORS ouvert) est necessaire pour situer le prix dans le corridor.
const POWER_LAW_PARAMS = {
  a: 5.2228837811119105e-17,
  n: 5.624094005195296,
  residualMin: -1.662418269092318,
  residualMax: 2.785386456005281,
  genesisDate: Date.UTC(2009, 0, 3),
};

// Sauvegarde optionnelle sur Google Drive (dossier prive appDataFolder).
// Client ID public (pas un secret: les apps OAuth "installees/SPA" exposent
// toujours leur client_id cote client, la securite vient du domaine
// autorise configure sur ce client dans Google Cloud Console).
const GOOGLE_CLIENT_ID = "334461656685-u94romlkpcr3d76i5f1e7g5b7jhdg1sk.apps.googleusercontent.com";
const GOOGLE_DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.appdata";
