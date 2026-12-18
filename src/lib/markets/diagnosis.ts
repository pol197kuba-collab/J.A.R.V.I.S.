// MARKET GRID — diagnoza botów: DLACZEGO gracz zarabia albo traci.
//
// Ranking mówi „ile”, ta diagnoza mówi „skąd”. Liczona na TEJ SAMEJ
// symulacji funduszu co ranking (fund.ts → FundRun), więc liczby się
// zgadzają z tym, co widać w /rynki. Czysta logika, bez I/O
// (dane: diagnosis.server.ts; zapis: market_diagnoses).
//
// Co liczy:
// 1. Rozbicie wyniku dzień po dniu na instrumenty (wycena pozycji po
//    zamknięciach, w PLN) i na pozycje od otwarcia do zamknięcia — od szczytu,
//    z ostatnich 14 dni i od startu: instrument, klasa, strona (kupno /
//    krótka sprzedaż), sytuacja rynkowa, sposób wyjścia, pewność (= dźwignia).
// 2. Gwałtowne ruchy (≥ SHOCK_SIGMA σ dziennej i ≥ SHOCK_MIN_PCT) — ile z
//    wyniku to pojedyncze zdarzenia (np. skandal wokół spółki), z nagłówkami
//    z tych dni. Strata na szoku to co innego niż strata na złej regule.
// 3. „AI z wnioskami” wobec zwykłego AI na tych samych instrumentach i dniach,
//    w złotówkach: wartość decyzji = stawka (te same reguły co fundusz) ×
//    ruch ceny w horyzoncie − koszty, bez stopów. Rozbite na to, CO wnioski
//    zmieniły: kierunek, pewność, „bez zmian”.
// 4. Wartość każdego wniosku: na prognozach, których sytuacji dotyczył — ile
//    zł dało „z wnioskami” wobec AI bez nich i czy model go posłuchał.
// 5. Z czego liczone są wnioski (źródła, powtórzenia), kalibracja pewności,
//    jakość danych i ustalenia (zdania z liczb — tak jak wnioski, nigdy opinia).
import {
  DEFAULT_RULES,
  fxToPln,
  HORIZON_EXIT_REASON,
  LIVE_STOP_REASON,
  LIVE_TAKE_REASON,
  MARGIN_CALL_REASON,
  Prices,
  STOP_LOSS_REASON,
  TAKE_PROFIT_REASON,
  targetWeight,
  type FundRules,
  type Trade,
} from "@/lib/fund/engine";
import type { FundRun, PlayerResult } from "@/lib/fund/fund";
import type { PricePoint } from "./series";
import { assetBySymbol } from "./assets";
import { lessonsOfPrediction, LESSON_WINDOW_DAYS, type LessonMeta } from "./lessons";
import { breakerRowOf, lessonsBreaker, type BreakerRow, type BreakerState } from "./breaker";
import { REGIME_LABEL_PL, isMarketRegime } from "./regime";

/** Wersja formatu raportu (market_diagnoses.version). */
export const DIAGNOSIS_VERSION = 1;
/** Gwałtowny ruch: co najmniej tyle σ dziennej z 20 sesji… */
export const SHOCK_SIGMA = 3;
/** …i co najmniej tyle procent (żeby spokojny instrument nie dawał „szoków” po 0,5%). */
export const SHOCK_MIN_PCT = 2;
/** Główny horyzont prognoz, na których grają gracze 2-dniowi. */
const MAIN_HORIZON = 2;
/** Próg zmiany pewności, od którego „z wnioskami” liczy się jako śmielsze / ostrożniejsze. */
const CONF_STEP = 10;
const TOP = 8;

// ------------------------------------------------------------ wejście ----

export type DiagPrediction = {
  id: string;
  symbol: string;
  source: string;
  horizonDays: number;
  madeOn: string;
  direction: string;
  confidence: number;
  rationale: string | null;
  regime: string | null;
  outcome: string | null;
  actualChangePct: number | null;
  stale: boolean;
  lessons: unknown;
  lessonsMeta: unknown;
  /** Stan bezpiecznika, gdy wyłączył wnioski (breaker.ts); brak = wnioski grały. */
  lessonsOff?: unknown;
  features: unknown;
  model: string | null;
};

export type DiagNews = {
  title: string;
  publishedAt: string | null;
  symbols: string[];
  impact: string | null;
  impactScore: number | null;
};

export type DiagInput = {
  asOf: string;
  run: FundRun;
  closes: Map<string, PricePoint[]>;
  predictions: DiagPrediction[];
  news: DiagNews[];
  /** Pełne reguły gracza (ustawienia funduszu) — do wartości decyzji. */
  rulesFor: (playerKey: string) => FundRules;
};

// ------------------------------------------------------------ wynik ----

export type Slice = { key: string; label: string; pnl: number; episodes: number };

export type EpisodeView = {
  symbol: string;
  label: string;
  side: "long" | "short";
  openedOn: string;
  closedOn: string | null;
  exit: ExitKind;
  pnl: number;
  shockPnl: number;
  confidence: number;
  regime: string | null;
  rationale: string | null;
  lessons: string[];
  /** Dla „AI z wnioskami”: co tego dnia mówiło zwykłe AI. */
  counterpart: { direction: string; confidence: number; rationale: string | null } | null;
  /** Wskaźniki z chwili prognozy (gdy zapisane). */
  features: FeatureSnap | null;
};

export type FeatureSnap = { [key: string]: number | string | null | string[] };

export type ShockView = {
  date: string;
  symbol: string;
  label: string;
  movePct: number;
  sigmas: number;
  pnl: number;
  headlines: string[];
};

export type Attribution = {
  key: "since_peak" | "last14" | "all";
  label: string;
  from: string;
  to: string;
  navFrom: number;
  navTo: number;
  change: number;
  changePct: number;
  /** Część zmiany niezwiązana z instrumentami: koszt dźwigni, pożyczki papierów, zaokrąglenia. */
  otherPln: number;
  bySymbol: Slice[];
  byClass: Slice[];
  bySide: Slice[];
  byRegime: Slice[];
  byExit: Slice[];
  byConfidence: Slice[];
  /**
   * Strona × RSI w dniu prognozy otwierającej (features.rsi, range60) —
   * dowód dla blokady shortów na wyprzedaniu (fundusz: oversoldGuard).
   * Brak przy raportach sprzed 2026-12-18.
   */
  byRsi?: Slice[];
  shocks: { pnl: number; count: number; top: ShockView[] };
  worst: EpisodeView[];
  best: EpisodeView[];
};

export type PlayerDiagnosis = {
  key: string;
  label: string;
  kind: string;
  navNow: number;
  returnPct: number;
  peak: { date: string; nav: number };
  drawdownPct: number;
  trades: number;
  windows: Attribution[];
};

export type AbCategory = {
  key: "same" | "bolder" | "timid" | "flip" | "to_flat" | "from_flat";
  label: string;
  n: number;
  learnedPln: number;
  aiPln: number;
  deltaPln: number;
  learnedHits: number;
  aiHits: number;
};

export type AbPair = {
  symbol: string;
  madeOn: string;
  regime: string | null;
  learned: {
    direction: string;
    confidence: number;
    rationale: string | null;
    pln: number;
    outcome: string | null;
  };
  ai: {
    direction: string;
    confidence: number;
    rationale: string | null;
    pln: number;
    outcome: string | null;
  };
  deltaPln: number;
  category: AbCategory["key"];
  lessons: string[];
};

export type LessonValue = {
  key: string;
  text: string;
  kind: string;
  regime: string;
  assetClass: string | null;
  direction: string | null;
  sign: 1 | -1;
  firstSeen: string;
  lastSeen: string;
  days: number;
  /** Ile prognóz (rozliczonych, z parą AI) było w sytuacji tego wniosku. */
  applied: number;
  /** W ilu z nich „z wnioskami” zrobiło to, co wniosek zalecał. */
  followed: number;
  /** W ilu zwykłe AI i tak zrobiło to samo (wniosek nic nie zmieniał). */
  aiAlreadyFollowed: number;
  /** W ilu decyzja „z wnioskami” różniła się od AI. */
  changed: number;
  deltaPln: number;
  learnedHits: number;
  aiHits: number;
  /** true = wniosek odtworzony ze zdania (prognozy sprzed lessons_meta). */
  legacy: boolean;
};

export type CalibrationRow = {
  source: string;
  bucket: string;
  n: number;
  hits: number;
  hitPct: number;
  avgPln: number;
};

export type Finding = { severity: "high" | "medium" | "info"; text: string };

export type DiagnosisReport = {
  version: number;
  asOf: string;
  start: string;
  players: PlayerDiagnosis[];
  ab: {
    pairs: number;
    pending: number;
    learnedPln: number;
    aiPln: number;
    deltaPln: number;
    categories: AbCategory[];
    byRegime: Slice[];
    byClass: Slice[];
    top: AbPair[];
  };
  lessons: LessonValue[];
  lessonPool: {
    windowDays: number;
    rows: number;
    uniqueSymbolDays: number;
    /** Ile razy średnio liczona jest ta sama sytuacja (instrument × dzień). */
    duplication: number;
    bySource: Array<{ source: string; rows: number }>;
  };
  calibration: CalibrationRow[];
  /** Bezpiecznik wniosków na koniec dnia raportu (raporty sprzed 2026-12-09 go nie mają). */
  breaker?: BreakerState | null;
  dataQuality: {
    predictionsBySource: Array<{ source: string; rows: number }>;
    aiDaysWithoutLearned: number;
    withFeatures: number;
    learnedWithMeta: number;
    learnedLegacy: number;
    unparsedLessonTexts: number;
  };
  findings: Finding[];
};

// ------------------------------------------------------- pomocnicze ----

export type ExitKind = "signal" | "horizon" | "stop" | "take" | "margin" | "alarm" | "open";

const EXIT_LABEL: Record<ExitKind, string> = {
  signal: "nowa prognoza (zmiana / „bez zmian”)",
  horizon: "koniec horyzontu",
  stop: "stop-loss",
  take: "take-profit",
  margin: "margin call",
  alarm: "alarm AI",
  open: "wciąż otwarta",
};

export function exitKindOf(reason: string | null, isPrediction: boolean): ExitKind {
  if (reason === STOP_LOSS_REASON || reason === LIVE_STOP_REASON) return "stop";
  if (reason === TAKE_PROFIT_REASON || reason === LIVE_TAKE_REASON) return "take";
  if (reason === MARGIN_CALL_REASON) return "margin";
  if (reason === HORIZON_EXIT_REASON) return "horizon";
  if (isPrediction) return "signal";
  return "alarm";
}

const CLASS_PL: Record<string, string> = {
  crypto: "krypto",
  equity: "akcje",
  index: "indeksy",
  commodity: "surowce",
  fx: "waluty",
  etf: "ETF",
};

const classOf = (symbol: string): string => assetBySymbol(symbol)?.assetClass ?? "other";
const labelOf = (symbol: string): string => assetBySymbol(symbol)?.label ?? symbol;
const regimeLabel = (r: string | null): string =>
  r && isMarketRegime(r) ? REGIME_LABEL_PL[r] : "nieznana";

const round = (v: number, d = 2): number => Math.round(v * 10 ** d) / 10 ** d;

const BUCKET_KEYS = ["lt60", "60_75", "75_90", "90"];
const BUCKET_LABELS = [
  "< 60% (bez dźwigni)",
  "60–74% (mała dźwignia)",
  "75–89% (duża dźwignia)",
  "90–100% (pełna dźwignia)",
];

/**
 * Wiersze kalibracji: źródło, potem pewność od najniższej. Także dla raportów
 * zapisanych przed poprawką (sortowały się tekstowo: „60–74” przed „< 60”).
 */
export function sortCalibration<T extends { source: string; bucket: string }>(rows: T[]): T[] {
  const rank = (b: string) => {
    const i = BUCKET_LABELS.indexOf(b);
    return i < 0 ? BUCKET_LABELS.length : i;
  };
  return [...rows].sort(
    (a, b) => a.source.localeCompare(b.source) || rank(a.bucket) - rank(b.bucket),
  );
}

/** Przedział RSI przy wejściu, z położeniem w zakresie 60 sesji dla skrajności. */
export function rsiBucket(features: unknown): { key: string; label: string } {
  const f = features && typeof features === "object" ? (features as Record<string, unknown>) : {};
  const rsi = typeof f.rsi === "number" ? f.rsi : null;
  const range = typeof f.range60 === "number" ? f.range60 : null;
  if (rsi === null) return { key: "na", label: "RSI nieznane" };
  if (rsi <= 35)
    return range !== null && range <= 15
      ? { key: "os_low", label: "RSI ≤ 35, dno zakresu" }
      : { key: "os", label: "RSI ≤ 35" };
  if (rsi >= 65) return { key: "ob", label: "RSI ≥ 65" };
  return { key: "mid", label: "RSI 35–65" };
}

/** Przedział pewności; `rank` = kolejność od najniższej (klucze nie sortują się tekstowo). */
function confBucket(confidence: number): { key: string; rank: number; label: string } {
  const rank = confidence < 60 ? 0 : confidence < 75 ? 1 : confidence < 90 ? 2 : 3;
  return { key: BUCKET_KEYS[rank], rank, label: BUCKET_LABELS[rank] };
}

function addSlice(map: Map<string, Slice>, key: string, label: string, pnl: number, ep: number) {
  const s = map.get(key) ?? { key, label, pnl: 0, episodes: 0 };
  s.pnl += pnl;
  s.episodes += ep;
  map.set(key, s);
}

const sortSlices = (m: Map<string, Slice>, limit = TOP): Slice[] =>
  [...m.values()]
    .map((s) => ({ ...s, pnl: round(s.pnl) }))
    .sort((a, b) => a.pnl - b.pnl || a.key.localeCompare(b.key))
    .slice(0, limit);

/** Najgorsze i najlepsze naraz (lista posortowana od straty): obie końcówki. */
const extremes = (m: Map<string, Slice>, limit = TOP): Slice[] => {
  const all = [...m.values()]
    .map((s) => ({ ...s, pnl: round(s.pnl) }))
    .sort((a, b) => a.pnl - b.pnl || a.key.localeCompare(b.key));
  if (all.length <= limit) return all;
  const half = Math.ceil(limit / 2);
  return [...all.slice(0, half), ...all.slice(-(limit - half))];
};

// ------------------------------------------- 1. wycena dzień po dniu ----

type Episode = {
  id: number;
  symbol: string;
  side: "long" | "short";
  openedOn: string;
  closedOn: string | null;
  exit: ExitKind;
  openPredictionId: string | null;
  confidence: number;
  openReason: string | null;
  pnl: number;
};

type DayPnl = { date: string; symbol: string; pnl: number; episode: number; shock: boolean };

type ShockDay = { movePct: number; sigmas: number };

/** Gwałtowne ruchy instrumentu: data → ruch dnia i jego wielkość w σ. */
function shockDays(points: PricePoint[]): Map<string, ShockDay> {
  const out = new Map<string, ShockDay>();
  const s = [...points].filter((p) => p.close > 0).sort((a, b) => (a.date < b.date ? -1 : 1));
  const r: number[] = [];
  for (let i = 1; i < s.length; i++) r.push(s[i].close / s[i - 1].close - 1);
  for (let i = 20; i < r.length; i++) {
    const window = r.slice(i - 20, i);
    const mean = window.reduce((a, b) => a + b, 0) / window.length;
    const sd = Math.sqrt(window.reduce((a, b) => a + (b - mean) ** 2, 0) / (window.length - 1));
    if (!(sd > 1e-9)) continue;
    const sig = Math.abs(r[i]) / sd;
    if (sig >= SHOCK_SIGMA && Math.abs(r[i]) * 100 >= SHOCK_MIN_PCT) {
      out.set(s[i + 1].date, { movePct: round(r[i] * 100), sigmas: round(sig, 1) });
    }
  }
  return out;
}

/**
 * Wynik gracza rozbity na dni × instrumenty i na pozycje (od otwarcia do
 * zamknięcia). Wynik dnia instrumentu = wycena na koniec dnia − wycena na
 * koniec poprzedniego − wpłaty w pozycję (kupno − sprzedaż) − prowizje.
 */
export function attributeDaily(
  player: PlayerResult,
  prices: Prices,
  shocks: Map<string, Map<string, ShockDay>>,
  /** Uzasadnienie prognozy po id — transakcja z tym powodem to decyzja prognozy, nie alarm. */
  rationaleOf: Map<string, string | null>,
): { days: DayPnl[]; episodes: Episode[] } {
  const trades = [...player.result.trades];
  const byDate = new Map<string, Trade[]>();
  for (const t of trades) {
    const list = byDate.get(t.executedOn) ?? [];
    list.push(t);
    byDate.set(t.executedOn, list);
  }
  const dates = [...new Set([...player.result.nav.map((n) => n.date), ...byDate.keys()])].sort();
  const units = new Map<string, number>();
  const value = new Map<string, number>();
  const open = new Map<string, Episode>();
  const episodes: Episode[] = [];
  const days: DayPnl[] = [];

  const valueOn = (symbol: string, u: number, date: string): number => {
    if (u === 0) return 0;
    const px = prices.atOrBefore(symbol, date);
    const fx = fxToPln(prices, assetBySymbol(symbol)?.currency ?? "PLN", date);
    return px !== null && fx !== null ? u * px * fx : 0;
  };

  for (const date of dates) {
    const flow = new Map<string, number>();
    const touched = new Map<string, Episode>();
    for (const t of byDate.get(date) ?? []) {
      const before = units.get(t.symbol) ?? 0;
      const after = before + (t.side === "buy" ? t.units : -t.units);
      const cashIn = (t.side === "buy" ? t.notionalPln : -t.notionalPln) + t.feePln;
      flow.set(t.symbol, (flow.get(t.symbol) ?? 0) + cashIn);
      const cur = open.get(t.symbol);
      if (cur) touched.set(t.symbol, cur);
      const flipped = before !== 0 && Math.sign(after) !== Math.sign(before);
      const isPred =
        t.predictionId !== null &&
        rationaleOf.has(t.predictionId) &&
        (rationaleOf.get(t.predictionId) ?? null) === (t.reason ?? null);
      if (cur && (Math.abs(after) < 1e-9 || flipped)) {
        cur.closedOn = date;
        cur.exit = exitKindOf(t.reason, isPred);
        open.delete(t.symbol);
      }
      if (Math.abs(after) > 1e-9 && (before === 0 || flipped)) {
        const ep: Episode = {
          id: episodes.length,
          symbol: t.symbol,
          side: after > 0 ? "long" : "short",
          openedOn: date,
          closedOn: null,
          exit: "open",
          openPredictionId: t.predictionId,
          confidence: t.confidence,
          openReason: t.reason,
          pnl: 0,
        };
        episodes.push(ep);
        open.set(t.symbol, ep);
        if (!touched.has(t.symbol)) touched.set(t.symbol, ep);
      }
      units.set(t.symbol, Math.abs(after) < 1e-9 ? 0 : after);
    }
    const symbols = new Set([...value.keys(), ...flow.keys()]);
    for (const symbol of symbols) {
      const v1 = valueOn(symbol, units.get(symbol) ?? 0, date);
      const v0 = value.get(symbol) ?? 0;
      const pnl = v1 - v0 - (flow.get(symbol) ?? 0);
      if (v1 === 0) value.delete(symbol);
      else value.set(symbol, v1);
      // Dzień należy do pozycji, która była otwarta na jego początku (albo
      // otwarta tego dnia) — także gdy tego dnia ją zamknięto.
      const ep = touched.get(symbol) ?? open.get(symbol);
      if (!ep || Math.abs(pnl) < 0.005) continue;
      ep.pnl += pnl;
      days.push({
        date,
        symbol,
        pnl,
        episode: ep.id,
        shock: shocks.get(symbol)?.has(date) ?? false,
      });
    }
  }
  return { days, episodes };
}

// -------------------------------------------- 2. wartość decyzji (A/B) ----

/** Wartość decyzji w PLN: stawka wg reguł × ruch w horyzoncie − koszty, bez stopów. */
export function decisionPln(
  p: { symbol: string; direction: string; confidence: number; actualChangePct: number | null },
  rules: FundRules,
): number | null {
  if (p.actualChangePct === null || !Number.isFinite(p.actualChangePct)) return null;
  if (p.direction !== "up" && p.direction !== "down") return 0;
  const w = targetWeight(
    {
      symbol: p.symbol,
      madeOn: "",
      direction: p.direction,
      confidence: p.confidence,
      reason: null,
      predictionId: null,
    },
    { ...rules, allowShort: true },
  );
  if (w === null) return 0;
  const cls = classOf(p.symbol) as keyof FundRules["spreadByClass"];
  const spread = rules.spreadByClass[cls] ?? rules.spreadByClass.equity;
  const cost = 2 * rules.commissionRate + spread;
  const move = (p.direction === "up" ? 1 : -1) * (p.actualChangePct / 100);
  return Math.abs(w) * rules.startCashPln * (move - cost);
}

const AB_LABEL: Record<AbCategory["key"], string> = {
  same: "ta sama decyzja",
  bolder: "ten sam kierunek, wyższa pewność (większa stawka)",
  timid: "ten sam kierunek, niższa pewność",
  flip: "przeciwny kierunek",
  to_flat: "wnioski kazały odpuścić („bez zmian”)",
  from_flat: "wnioski kazały zagrać (AI mówiło „bez zmian”)",
};

export function abCategory(
  learned: { direction: string; confidence: number },
  ai: { direction: string; confidence: number },
): AbCategory["key"] {
  const lf = learned.direction === "flat";
  const af = ai.direction === "flat";
  if (lf && af) return "same";
  if (lf) return "to_flat";
  if (af) return "from_flat";
  if (learned.direction !== ai.direction) return "flip";
  if (learned.confidence - ai.confidence >= CONF_STEP) return "bolder";
  if (ai.confidence - learned.confidence >= CONF_STEP) return "timid";
  return "same";
}

/** Co wniosek zalecał: zagrać dany kierunek (take) albo go unikać (avoid). */
export function lessonStance(l: LessonMeta): { act: "take" | "avoid"; direction: string } | null {
  if (!l.direction) return null;
  if (l.kind === "base_rate") return { act: "take", direction: l.direction };
  return { act: l.sign > 0 ? "take" : "avoid", direction: l.direction };
}

export const followsLesson = (
  stance: { act: "take" | "avoid"; direction: string },
  direction: string,
): boolean =>
  stance.act === "take" ? direction === stance.direction : direction !== stance.direction;

/** Czy wniosek dotyczy prognozy: ta sama sytuacja rynkowa i (gdy podana) klasa. */
export const lessonApplies = (l: LessonMeta, regime: string | null, symbol: string): boolean =>
  regime !== null &&
  l.regime === regime &&
  (l.assetClass === null || l.assetClass === classOf(symbol));

// ----------------------------------------------------------- główna ----

const fmtPln = (v: number): string =>
  `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.round(Math.abs(v)).toLocaleString("pl-PL")} zł`;
/** Trafność bez znaku, po polsku: 33,6%. */
const fmtHit = (v: number): string =>
  `${v.toLocaleString("pl-PL", { minimumFractionDigits: 0, maximumFractionDigits: 1 })}%`;
const fmtPct = (v: number, d = 1): string =>
  `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toLocaleString("pl-PL", {
    minimumFractionDigits: d,
    maximumFractionDigits: d,
  })}%`;

export function buildDiagnosis(input: DiagInput): DiagnosisReport {
  const { run, asOf } = input;
  const prices = new Prices(input.closes);
  const shocks = new Map<string, Map<string, ShockDay>>();
  for (const [symbol, points] of input.closes) shocks.set(symbol, shockDays(points));

  const live = input.predictions.filter((p) => !p.stale);
  const byId = new Map(live.map((p) => [p.id, p]));
  const rationaleOf = new Map(live.map((p) => [p.id, p.rationale]));
  const pairKey = (p: { symbol: string; madeOn: string; horizonDays: number }) =>
    `${p.symbol}|${p.madeOn}|${p.horizonDays}`;
  const aiByKey = new Map(live.filter((p) => p.source === "ai").map((p) => [pairKey(p), p]));

  const newsFor = (symbol: string, date: string): string[] => {
    const from = Date.parse(`${date}T00:00:00Z`) - 2 * 86_400_000;
    const to = Date.parse(`${date}T23:59:59Z`) + 86_400_000;
    return input.news
      .filter((n) => {
        if (!n.symbols.includes(symbol) || !n.publishedAt) return false;
        const t = Date.parse(n.publishedAt);
        return t >= from && t <= to;
      })
      .sort((a, b) => Math.abs(b.impactScore ?? 0) - Math.abs(a.impactScore ?? 0))
      .slice(0, 3)
      .map((n) => n.title);
  };

  const episodeView = (ep: Episode, shockPnl: number): EpisodeView => {
    const p = ep.openPredictionId ? byId.get(ep.openPredictionId) : undefined;
    const counter = p && p.source === "ai_learned" ? aiByKey.get(pairKey(p)) : undefined;
    const lessons = p ? lessonsOfPrediction(p.lessons, p.lessonsMeta).lessons : [];
    return {
      symbol: ep.symbol,
      label: labelOf(ep.symbol),
      side: ep.side,
      openedOn: ep.openedOn,
      closedOn: ep.closedOn,
      exit: ep.exit,
      pnl: round(ep.pnl),
      shockPnl: round(shockPnl),
      confidence: ep.confidence,
      regime: p?.regime ?? null,
      rationale: p?.rationale ?? ep.openReason,
      lessons: p
        ? lessons
            .filter((l) => lessonApplies(l, p.regime, p.symbol))
            .map((l) => l.text ?? l.key)
            .slice(0, 3)
        : [],
      counterpart: counter
        ? {
            direction: counter.direction,
            confidence: counter.confidence,
            rationale: counter.rationale,
          }
        : null,
      features:
        p && p.features && typeof p.features === "object"
          ? pickFeatures(p.features as Record<string, unknown>)
          : null,
    };
  };

  // ---- 1. gracze
  const players: PlayerDiagnosis[] = run.players.map((player) => {
    const nav = player.result.nav;
    const startCash = nav[0]?.navPln ?? DEFAULT_RULES.startCashPln;
    const last = nav[nav.length - 1];
    let peak = nav[0] ?? { date: run.start, navPln: startCash };
    for (const n of nav) if (n.navPln > peak.navPln) peak = n;
    const navNow = last?.navPln ?? startCash;
    const base: PlayerDiagnosis = {
      key: player.key,
      label: player.label,
      kind: player.kind,
      navNow: round(navNow),
      returnPct: round(player.metrics.returnPct),
      peak: { date: peak.date, nav: round(peak.navPln) },
      drawdownPct: peak.navPln > 0 ? round((navNow / peak.navPln - 1) * 100) : 0,
      trades: player.metrics.trades,
      windows: [],
    };
    if (player.kind !== "source" || nav.length < 2) return base;

    const { days, episodes } = attributeDaily(player, prices, shocks, rationaleOf);
    const navOn = new Map(nav.map((n) => [n.date, n.navPln]));
    const windows: Array<{ key: Attribution["key"]; label: string; from: string }> = [];
    if (base.drawdownPct <= -1 && peak.date < last.date)
      windows.push({ key: "since_peak", label: `Od szczytu ${peak.date}`, from: peak.date });
    const from14 = nav[Math.max(0, nav.length - 15)].date;
    windows.push({ key: "last14", label: "Ostatnie 14 dni", from: from14 });
    if (!windows.some((w) => w.from === nav[0].date))
      windows.push({ key: "all", label: "Od startu", from: nav[0].date });

    base.windows = windows.map((w) => {
      const inWin = days.filter((d) => d.date > w.from && d.date <= last.date);
      const navFrom = navOn.get(w.from) ?? nav[0].navPln;
      const maps = {
        symbol: new Map<string, Slice>(),
        cls: new Map<string, Slice>(),
        side: new Map<string, Slice>(),
        regime: new Map<string, Slice>(),
        exit: new Map<string, Slice>(),
        conf: new Map<string, Slice>(),
        rsi: new Map<string, Slice>(),
      };
      const epPnl = new Map<number, { pnl: number; shock: number }>();
      const shockMap = new Map<string, ShockView>();
      let symbolsTotal = 0;
      for (const d of inWin) {
        symbolsTotal += d.pnl;
        const e = epPnl.get(d.episode) ?? { pnl: 0, shock: 0 };
        e.pnl += d.pnl;
        if (d.shock) {
          e.shock += d.pnl;
          const sh = shocks.get(d.symbol)?.get(d.date);
          const k = `${d.date}|${d.symbol}`;
          const v = shockMap.get(k) ?? {
            date: d.date,
            symbol: d.symbol,
            label: labelOf(d.symbol),
            movePct: sh?.movePct ?? 0,
            sigmas: sh?.sigmas ?? 0,
            pnl: 0,
            headlines: newsFor(d.symbol, d.date),
          };
          v.pnl += d.pnl;
          shockMap.set(k, v);
        }
        epPnl.set(d.episode, e);
      }
      for (const [id, { pnl }] of epPnl) {
        const ep = episodes[id];
        const p = ep.openPredictionId ? byId.get(ep.openPredictionId) : undefined;
        const cls = classOf(ep.symbol);
        addSlice(maps.symbol, ep.symbol, labelOf(ep.symbol), pnl, 1);
        addSlice(maps.cls, cls, CLASS_PL[cls] ?? cls, pnl, 1);
        addSlice(
          maps.side,
          ep.side,
          ep.side === "long" ? "kupno (długie)" : "krótka sprzedaż",
          pnl,
          1,
        );
        addSlice(maps.regime, p?.regime ?? "none", regimeLabel(p?.regime ?? null), pnl, 1);
        addSlice(maps.exit, ep.exit, EXIT_LABEL[ep.exit], pnl, 1);
        const b = confBucket(ep.confidence);
        addSlice(maps.conf, b.key, b.label, pnl, 1);
        const rb = rsiBucket(p?.features);
        addSlice(
          maps.rsi,
          `${ep.side}|${rb.key}`,
          `${ep.side === "long" ? "kupno" : "short"} · ${rb.label}`,
          pnl,
          1,
        );
      }
      const ranked = [...epPnl.entries()].sort((a, b) => a[1].pnl - b[1].pnl);
      const shocksList = [...shockMap.values()]
        .map((s) => ({ ...s, pnl: round(s.pnl) }))
        .sort((a, b) => Math.abs(b.pnl) - Math.abs(a.pnl));
      const navTo = last.navPln;
      return {
        key: w.key,
        label: w.label,
        from: w.from,
        to: last.date,
        navFrom: round(navFrom),
        navTo: round(navTo),
        change: round(navTo - navFrom),
        changePct: navFrom > 0 ? round((navTo / navFrom - 1) * 100) : 0,
        otherPln: round(navTo - navFrom - symbolsTotal),
        bySymbol: extremes(maps.symbol),
        byClass: sortSlices(maps.cls),
        bySide: sortSlices(maps.side),
        byRegime: sortSlices(maps.regime),
        byExit: sortSlices(maps.exit),
        byConfidence: sortSlices(maps.conf),
        byRsi: sortSlices(maps.rsi),
        shocks: {
          pnl: round(shocksList.reduce((s, x) => s + x.pnl, 0)),
          count: shocksList.length,
          top: shocksList.slice(0, 6),
        },
        worst: ranked
          .filter(([, v]) => v.pnl < 0)
          .slice(0, 5)
          .map(([id, v]) => episodeView({ ...episodes[id], pnl: v.pnl }, v.shock)),
        best: ranked
          .filter(([, v]) => v.pnl > 0)
          .reverse()
          .slice(0, 3)
          .map(([id, v]) => episodeView({ ...episodes[id], pnl: v.pnl }, v.shock)),
      };
    });
    return base;
  });

  // ---- 2. A/B: z wnioskami vs AI
  const rulesAi = input.rulesFor("ai");
  const rulesLearned = input.rulesFor("ai_learned");
  const learnedRows = live.filter(
    (p) => p.source === "ai_learned" && p.horizonDays === MAIN_HORIZON,
  );
  const cats = new Map<AbCategory["key"], AbCategory>();
  const abRegime = new Map<string, Slice>();
  const abClass = new Map<string, Slice>();
  const pairs: AbPair[] = [];
  let pending = 0;
  const lessonAgg = new Map<string, LessonValue>();
  const lessonDays = new Map<string, Set<string>>();
  let learnedWithMeta = 0;
  let learnedLegacy = 0;
  let unparsedLessonTexts = 0;

  for (const l of live.filter((p) => p.source === "ai_learned")) {
    const parsed = lessonsOfPrediction(l.lessons, l.lessonsMeta);
    const texts = Array.isArray(l.lessons) ? l.lessons.length : 0;
    if (parsed.parsed) {
      learnedLegacy += 1;
      unparsedLessonTexts += Math.max(0, texts - parsed.lessons.length);
    } else learnedWithMeta += 1;
    if (l.horizonDays !== MAIN_HORIZON) continue;
    for (const ls of parsed.lessons) {
      const v = lessonAgg.get(ls.key) ?? {
        key: ls.key,
        text: ls.text ?? ls.key,
        kind: ls.kind,
        regime: ls.regime,
        assetClass: ls.assetClass,
        direction: ls.direction,
        sign: ls.sign,
        firstSeen: l.madeOn,
        lastSeen: l.madeOn,
        days: 0,
        applied: 0,
        followed: 0,
        aiAlreadyFollowed: 0,
        changed: 0,
        deltaPln: 0,
        learnedHits: 0,
        aiHits: 0,
        legacy: parsed.parsed,
      };
      if (l.madeOn < v.firstSeen) v.firstSeen = l.madeOn;
      if (l.madeOn >= v.lastSeen) {
        v.lastSeen = l.madeOn;
        if (ls.text) v.text = ls.text;
      }
      if (!parsed.parsed) v.legacy = false;
      const ds = lessonDays.get(ls.key) ?? new Set<string>();
      ds.add(l.madeOn);
      lessonDays.set(ls.key, ds);
      v.days = ds.size;
      lessonAgg.set(ls.key, v);
    }
  }

  for (const l of learnedRows) {
    const a = aiByKey.get(pairKey(l));
    if (!a) continue;
    const lp = decisionPln(l, rulesLearned);
    const ap = decisionPln(a, rulesAi);
    if (lp === null || ap === null) {
      pending += 1;
      continue;
    }
    const category = abCategory(l, a);
    const c = cats.get(category) ?? {
      key: category,
      label: AB_LABEL[category],
      n: 0,
      learnedPln: 0,
      aiPln: 0,
      deltaPln: 0,
      learnedHits: 0,
      aiHits: 0,
    };
    c.n += 1;
    c.learnedPln += lp;
    c.aiPln += ap;
    c.deltaPln += lp - ap;
    if (l.outcome === "hit") c.learnedHits += 1;
    if (a.outcome === "hit") c.aiHits += 1;
    cats.set(category, c);
    addSlice(abRegime, l.regime ?? "none", regimeLabel(l.regime), lp - ap, 1);
    const cls = classOf(l.symbol);
    addSlice(abClass, cls, CLASS_PL[cls] ?? cls, lp - ap, 1);

    const applicable = lessonsOfPrediction(l.lessons, l.lessonsMeta).lessons.filter((ls) =>
      lessonApplies(ls, l.regime, l.symbol),
    );
    for (const ls of applicable) {
      const v = lessonAgg.get(ls.key);
      if (!v) continue;
      v.applied += 1;
      v.deltaPln += lp - ap;
      if (l.outcome === "hit") v.learnedHits += 1;
      if (a.outcome === "hit") v.aiHits += 1;
      if (category !== "same") v.changed += 1;
      const st = lessonStance(ls);
      if (st && followsLesson(st, l.direction)) v.followed += 1;
      if (st && followsLesson(st, a.direction)) v.aiAlreadyFollowed += 1;
    }
    pairs.push({
      symbol: l.symbol,
      madeOn: l.madeOn,
      regime: l.regime,
      learned: {
        direction: l.direction,
        confidence: l.confidence,
        rationale: l.rationale,
        pln: round(lp),
        outcome: l.outcome,
      },
      ai: {
        direction: a.direction,
        confidence: a.confidence,
        rationale: a.rationale,
        pln: round(ap),
        outcome: a.outcome,
      },
      deltaPln: round(lp - ap),
      category,
      lessons: applicable.map((ls) => ls.text ?? ls.key).slice(0, 3),
    });
  }
  const categories = [...cats.values()]
    .map((c) => ({
      ...c,
      learnedPln: round(c.learnedPln),
      aiPln: round(c.aiPln),
      deltaPln: round(c.deltaPln),
    }))
    .sort((a, b) => a.deltaPln - b.deltaPln);
  const abLearned = categories.reduce((s, c) => s + c.learnedPln, 0);
  const abAi = categories.reduce((s, c) => s + c.aiPln, 0);

  const lessons = [...lessonAgg.values()]
    .map((v) => ({ ...v, deltaPln: round(v.deltaPln) }))
    .sort((a, b) => a.deltaPln - b.deltaPln || b.applied - a.applied);

  // ---- 3. z czego liczone są wnioski (to samo okno i filtr co loadLessonInputs:
  //         od 2026-12-09 tylko AI bez wniosków)
  const since = Date.parse(`${asOf}T00:00:00Z`) - LESSON_WINDOW_DAYS * 86_400_000;
  const pool = input.predictions.filter(
    (p) =>
      !p.stale &&
      p.source === "ai" &&
      p.horizonDays === MAIN_HORIZON &&
      (p.outcome === "hit" || p.outcome === "miss") &&
      Date.parse(`${p.madeOn}T12:00:00Z`) >= since,
  );
  const poolSources = new Map<string, number>();
  for (const p of pool) poolSources.set(p.source, (poolSources.get(p.source) ?? 0) + 1);
  const uniqueSymbolDays = new Set(pool.map((p) => `${p.symbol}|${p.madeOn}`)).size;

  // ---- 4. kalibracja pewności
  const calib = new Map<string, CalibrationRow & { sum: number; rank: number }>();
  for (const p of live) {
    if (p.horizonDays !== MAIN_HORIZON || (p.outcome !== "hit" && p.outcome !== "miss")) continue;
    const pln = decisionPln(p, input.rulesFor(p.source)) ?? 0;
    const b = confBucket(p.confidence);
    const key = `${p.source}|${b.rank}`;
    const row = calib.get(key) ?? {
      source: p.source,
      bucket: b.label,
      rank: b.rank,
      n: 0,
      hits: 0,
      hitPct: 0,
      avgPln: 0,
      sum: 0,
    };
    row.n += 1;
    if (p.outcome === "hit") row.hits += 1;
    row.sum += pln;
    calib.set(key, row);
  }
  const calibration = [...calib.values()]
    .sort((a, b) => a.source.localeCompare(b.source) || a.rank - b.rank)
    .map(({ sum, rank: _rank, ...r }) => ({
      ...r,
      hitPct: r.n > 0 ? round((r.hits / r.n) * 100, 1) : 0,
      avgPln: r.n > 0 ? round(sum / r.n) : 0,
    }));

  // ---- 4b. bezpiecznik wniosków — ta sama decyzja co typer na koniec dnia raportu
  const breakerRows: BreakerRow[] = input.predictions.flatMap((p) => {
    if (p.stale || p.horizonDays !== MAIN_HORIZON) return [];
    if (p.outcome !== "hit" && p.outcome !== "miss") return [];
    const row = breakerRowOf({
      source: p.source,
      symbol: p.symbol,
      madeAt: `${p.madeOn}T12:00:00Z`,
      direction: p.direction,
      confidence: p.confidence,
      actualChangePct: p.actualChangePct,
      lessons: p.lessons,
      lessonsOff: p.lessonsOff ?? null,
    });
    return row ? [row] : [];
  });
  const breaker = lessonsBreaker(breakerRows, Date.parse(`${asOf}T23:59:59Z`));

  // ---- 5. jakość danych
  const bySource = new Map<string, number>();
  for (const p of live) bySource.set(p.source, (bySource.get(p.source) ?? 0) + 1);
  const aiDays = new Set(live.filter((p) => p.source === "ai").map((p) => p.madeOn));
  const learnedDays = new Set(live.filter((p) => p.source === "ai_learned").map((p) => p.madeOn));
  const aiDaysWithoutLearned = [...aiDays].filter((d) => !learnedDays.has(d)).length;

  const report: DiagnosisReport = {
    version: DIAGNOSIS_VERSION,
    asOf,
    start: run.start,
    players,
    ab: {
      pairs: categories.reduce((s, c) => s + c.n, 0),
      pending,
      learnedPln: round(abLearned),
      aiPln: round(abAi),
      deltaPln: round(abLearned - abAi),
      categories,
      byRegime: sortSlices(abRegime),
      byClass: sortSlices(abClass),
      top: pairs.sort((a, b) => Math.abs(b.deltaPln) - Math.abs(a.deltaPln)).slice(0, TOP),
    },
    lessons,
    lessonPool: {
      windowDays: LESSON_WINDOW_DAYS,
      rows: pool.length,
      uniqueSymbolDays,
      duplication: uniqueSymbolDays > 0 ? round(pool.length / uniqueSymbolDays) : 0,
      bySource: [...poolSources.entries()]
        .map(([source, rows]) => ({ source, rows }))
        .sort((a, b) => b.rows - a.rows),
    },
    calibration,
    breaker,
    dataQuality: {
      predictionsBySource: [...bySource.entries()]
        .map(([source, rows]) => ({ source, rows }))
        .sort((a, b) => b.rows - a.rows),
      aiDaysWithoutLearned,
      withFeatures: live.filter((p) => p.features !== null && p.features !== undefined).length,
      learnedWithMeta,
      learnedLegacy,
      unparsedLessonTexts,
    },
    findings: [],
  };
  report.findings = findingsOf(report);
  return report;
}

const FEATURE_KEYS = ["rsi", "mom5", "mom20", "smaSpreadPct", "range60", "volatility", "rank"];

function pickFeatures(f: Record<string, unknown>): FeatureSnap {
  const out: FeatureSnap = {};
  const scalar = (v: unknown): number | string | null =>
    typeof v === "number" || typeof v === "string" ? v : null;
  for (const k of FEATURE_KEYS) if (k in f) out[k] = scalar(f[k]);
  const s = f.sentiment as { score?: unknown } | undefined;
  if (s && typeof s === "object") out.sentiment = scalar(s.score);
  if (Array.isArray(f.headlines))
    out.headlines = (f.headlines as unknown[])
      .filter((h): h is string => typeof h === "string")
      .slice(0, 2);
  return out;
}

// --------------------------------------------------------- ustalenia ----

const SOURCE_PL: Record<string, string> = {
  ai: "AI",
  ai_learned: "AI z wnioskami",
  signals: "Sygnały",
};

/** Ustalenia — zdania z policzonych liczb, od najważniejszych. */
export function findingsOf(r: DiagnosisReport): Finding[] {
  const out: Finding[] = [];
  for (const p of r.players.filter((x) => x.kind === "source")) {
    const w = p.windows.find((x) => x.key === "since_peak");
    if (!w || w.change >= 0) continue;
    const loss = -w.change;
    const severity = w.changePct <= -10 ? "high" : "medium";
    const worst = w.bySymbol.filter((s) => s.pnl < 0).slice(0, 3);
    out.push({
      severity,
      text:
        `${p.label}: od szczytu ${w.from} (${Math.round(w.navFrom).toLocaleString("pl-PL")} zł) ` +
        `${fmtPln(w.change)} (${fmtPct(w.changePct)}). Najwięcej: ` +
        worst
          .map((s) => `${s.label} ${fmtPln(s.pnl)} (${Math.round((-s.pnl / loss) * 100)}%)`)
          .join(", ") +
        ".",
    });
    if (w.shocks.count > 0 && Math.abs(w.shocks.pnl) >= 0.2 * loss) {
      const top = w.shocks.top[0];
      out.push({
        severity: "medium",
        text:
          `${p.label}: ${fmtPln(w.shocks.pnl)} od szczytu to gwałtowne ruchy cen ` +
          `(≥ ${SHOCK_SIGMA}σ, razy: ${w.shocks.count}), m.in. ${top.label} ${top.date}: ${fmtPct(top.movePct)} → ${fmtPln(top.pnl)}` +
          (top.headlines[0] ? ` („${top.headlines[0]}”)` : "") +
          ". To zdarzenia, nie reguła — oceniaj je osobno.",
      });
    }
    const short = w.bySide.find((s) => s.key === "short");
    const long = w.bySide.find((s) => s.key === "long");
    if (short && long && Math.abs(short.pnl - long.pnl) >= 0.3 * loss) {
      out.push({
        severity: "info",
        text: `${p.label} od szczytu: kupno ${fmtPln(long.pnl)}, krótka sprzedaż ${fmtPln(short.pnl)}.`,
      });
    }
    const stop = w.byExit.find((s) => s.key === "stop");
    if (stop && stop.pnl < 0 && -stop.pnl >= 0.3 * loss) {
      out.push({
        severity: "medium",
        text:
          `${p.label}: pozycje zamknięte stop-lossem dały od szczytu ${fmtPln(stop.pnl)} ` +
          `(${stop.episodes} pozycji) — stopy mogą być za ciasne na obecną zmienność.`,
      });
    }
    const highConf = w.byConfidence.filter((s) => s.key === "75_90" || s.key === "90");
    const hc = highConf.reduce((s, x) => s + x.pnl, 0);
    if (hc < 0 && -hc >= 0.4 * loss) {
      out.push({
        severity: "medium",
        text:
          `${p.label}: ${fmtPln(hc)} od szczytu z pozycji o pewności ≥ 75% (z dźwignią) — ` +
          "wysoka pewność nie szła w parze z trafnością.",
      });
    }
  }

  if (r.ab.pairs > 0) {
    const worst = r.ab.categories[0];
    out.push({
      severity: r.ab.deltaPln < 0 ? "high" : "info",
      text:
        `Wnioski wobec AI bez nich (par: ${r.ab.pairs}, wartość decyzji bez stopów): ` +
        `${fmtPln(r.ab.deltaPln)}.` +
        (worst && worst.deltaPln < 0
          ? ` Najwięcej kosztowało: ${worst.label} — ${worst.n}× ${fmtPln(worst.deltaPln)}.`
          : ""),
    });
  }
  const badLessons = r.lessons.filter((l) => l.applied >= 5 && l.deltaPln <= -300).slice(0, 2);
  for (const l of badLessons) {
    out.push({
      severity: "high",
      text:
        `Wniosek „${l.text.slice(0, 140)}${l.text.length > 140 ? "…" : ""}” — w ${l.applied} prognozach ` +
        `jego sytuacji ${fmtPln(l.deltaPln)} wobec AI bez wniosków (posłuchany ${l.followed}×, ` +
        `zmienił decyzję ${l.changed}×).`,
    });
  }
  const goodLessons = r.lessons.filter((l) => l.applied >= 5 && l.deltaPln >= 300);
  if (goodLessons.length > 0) {
    const g = goodLessons[goodLessons.length - 1];
    out.push({
      severity: "info",
      text: `Najlepszy wniosek: „${g.text.slice(0, 120)}…” — ${fmtPln(g.deltaPln)} w ${g.applied} prognozach.`,
    });
  }

  const own = r.lessonPool.bySource.find((s) => s.source === "ai_learned");
  if (r.lessonPool.rows > 0 && (r.lessonPool.duplication >= 1.5 || own)) {
    out.push({
      severity: "medium",
      text:
        `Wnioski liczone są z ${r.lessonPool.rows} prognoz (` +
        r.lessonPool.bySource
          .map((s) => `${SOURCE_PL[s.source] ?? s.source} ${s.rows}`)
          .join(", ") +
        `), a to tylko ${r.lessonPool.uniqueSymbolDays} różnych sytuacji (instrument × dzień) — ` +
        `każda liczona średnio ${r.lessonPool.duplication.toLocaleString("pl-PL")}×` +
        (own ? ", w tym własne prognozy „z wnioskami” (pętla sprzężenia)" : "") +
        ".",
    });
  }

  if (r.breaker?.off) {
    out.push({
      severity: "high",
      text: `Bezpiecznik wniosków włączony: ${r.breaker.reasonPl}.`,
    });
  }

  for (const source of ["ai_learned", "ai", "signals"]) {
    const rows = sortCalibration(r.calibration).filter((c) => c.source === source && c.n >= 10);
    if (rows.length < 2) continue;
    const low = rows[0];
    const high = rows[rows.length - 1];
    if (high.hitPct + 5 < low.hitPct) {
      out.push({
        severity: "medium",
        text:
          `${SOURCE_PL[source] ?? source}: pewność nie jest skalibrowana — ${high.bucket} trafia ` +
          `${fmtHit(high.hitPct)} (${high.n}), a ${low.bucket} ${fmtHit(low.hitPct)} (${low.n}). ` +
          "Większa stawka idzie w gorsze prognozy.",
      });
    }
  }
  if (r.dataQuality.learnedLegacy > 0) {
    out.push({
      severity: "info",
      text:
        `${r.dataQuality.learnedLegacy} prognoz „z wnioskami” sprzed zapisu wniosków jako dane — ` +
        "ich wnioski odtworzono ze zdań" +
        (r.dataQuality.unparsedLessonTexts > 0
          ? ` (${r.dataQuality.unparsedLessonTexts} zdań się nie dało).`
          : "."),
    });
  }
  const order = { high: 0, medium: 1, info: 2 } as const;
  return out.sort((a, b) => order[a.severity] - order[b.severity]);
}

// ---------------------------------------------------------- markdown ----

const mdCell = (s: string): string => s.replace(/\|/g, "/").replace(/\n/g, " ");

function slicesMd(title: string, slices: Slice[]): string {
  if (slices.length === 0) return "";
  return (
    `\n**${title}:** ` +
    slices.map((s) => `${mdCell(s.label)} ${fmtPln(s.pnl)} (${s.episodes})`).join(" · ")
  );
}

/** Raport jako markdown — do bazy (summary_md), schowka i dla Claude'a. */
export function diagnosisMarkdown(r: DiagnosisReport): string {
  const lines: string[] = [];
  lines.push(`# Diagnoza botów — ${r.asOf}`);
  lines.push(`Gra od ${r.start}. Format v${r.version}.`);
  lines.push("\n## Ustalenia");
  if (r.findings.length === 0) lines.push("- brak wyraźnych ustaleń");
  for (const f of r.findings) {
    const tag = f.severity === "high" ? "‼" : f.severity === "medium" ? "!" : "·";
    lines.push(`- ${tag} ${f.text}`);
  }

  lines.push("\n## Gracze");
  lines.push("| gracz | wycena | zwrot | szczyt | od szczytu | transakcje |");
  lines.push("|---|---:|---:|---|---:|---:|");
  for (const p of r.players) {
    lines.push(
      `| ${p.label} | ${Math.round(p.navNow).toLocaleString("pl-PL")} zł | ${fmtPct(p.returnPct, 2)} | ` +
        `${p.peak.date} | ${fmtPct(p.drawdownPct)} | ${p.trades} |`,
    );
  }

  for (const p of r.players.filter((x) => x.windows.some((w) => w.bySymbol.length > 0))) {
    lines.push(`\n## ${p.label} — skąd wynik`);
    for (const w of p.windows) {
      if (w.bySymbol.length === 0) continue;
      lines.push(
        `\n### ${w.label} (${w.from} → ${w.to}): ${fmtPln(w.change)} (${fmtPct(w.changePct)})` +
          (Math.abs(w.otherPln) >= 1 ? `, w tym koszty dźwigni i inne ${fmtPln(w.otherPln)}` : ""),
      );
      lines.push(
        [
          slicesMd("Instrumenty", w.bySymbol),
          slicesMd("Klasy", w.byClass),
          slicesMd("Strona", w.bySide),
          slicesMd("Sytuacja rynkowa", w.byRegime),
          slicesMd("Wyjście", w.byExit),
          slicesMd("Pewność", w.byConfidence),
          w.byRsi ? slicesMd("Strona i RSI przy wejściu", w.byRsi) : "",
        ]
          .filter(Boolean)
          .join("\n"),
      );
      if (w.shocks.count > 0) {
        lines.push(`\n**Gwałtowne ruchy:** ${w.shocks.count}, razem ${fmtPln(w.shocks.pnl)}`);
        for (const s of w.shocks.top)
          lines.push(
            `- ${s.date} ${s.label}: ${fmtPct(s.movePct)} (${s.sigmas.toLocaleString("pl-PL")}σ) → ${fmtPln(s.pnl)}` +
              (s.headlines.length > 0
                ? ` — ${s.headlines.map((h) => `„${mdCell(h)}”`).join("; ")}`
                : ""),
          );
      }
      if (w.key !== "all" && w.worst.length > 0) {
        lines.push("\n**Najgorsze pozycje:**");
        for (const e of w.worst) lines.push(`- ${episodeMd(e)}`);
      }
    }
  }

  if (r.ab.pairs > 0) {
    lines.push("\n## AI z wnioskami vs AI (te same instrumenty i dni)");
    lines.push(
      `Par: ${r.ab.pairs} (czeka na rozliczenie: ${r.ab.pending}). Z wnioskami ${fmtPln(r.ab.learnedPln)}, ` +
        `AI ${fmtPln(r.ab.aiPln)}, różnica ${fmtPln(r.ab.deltaPln)} (wartość decyzji bez stopów).`,
    );
    lines.push("| co wnioski zmieniły | n | z wnioskami | AI | różnica | trafienia z/bez |");
    lines.push("|---|---:|---:|---:|---:|---|");
    for (const c of r.ab.categories)
      lines.push(
        `| ${c.label} | ${c.n} | ${fmtPln(c.learnedPln)} | ${fmtPln(c.aiPln)} | ${fmtPln(c.deltaPln)} | ` +
          `${c.learnedHits}/${c.aiHits} |`,
      );
    lines.push(slicesMd("Różnica wg sytuacji", r.ab.byRegime));
    lines.push(slicesMd("Różnica wg klasy", r.ab.byClass));
    lines.push("\n**Największe różnice:**");
    for (const p of r.ab.top)
      lines.push(
        `- ${p.madeOn} ${p.symbol} (${regimeLabel(p.regime)}): z wnioskami ${p.learned.direction} ` +
          `${p.learned.confidence}% → ${fmtPln(p.learned.pln)}; AI ${p.ai.direction} ${p.ai.confidence}% → ` +
          `${fmtPln(p.ai.pln)}. Uzasadnienie z wnioskami: ${mdCell(p.learned.rationale ?? "—")}` +
          (p.lessons.length > 0
            ? ` Wnioski: ${p.lessons.map((l) => `„${mdCell(l)}”`).join("; ")}`
            : ""),
      );
  }

  if (r.lessons.length > 0) {
    lines.push("\n## Wartość wniosków");
    lines.push("| wniosek | dni | dotyczył | posłuchany | AI i tak | zmienił | różnica zł |");
    lines.push("|---|---:|---:|---:|---:|---:|---:|");
    for (const l of r.lessons)
      lines.push(
        `| ${mdCell(l.text)}${l.legacy ? " *(odtworzony)*" : ""} | ${l.days} (${l.firstSeen}–${l.lastSeen}) | ` +
          `${l.applied} | ${l.followed} | ${l.aiAlreadyFollowed} | ${l.changed} | ${fmtPln(l.deltaPln)} |`,
      );
  }

  lines.push("\n## Z czego liczone są wnioski");
  lines.push(
    `Okno ${r.lessonPool.windowDays} dni: ${r.lessonPool.rows} rozliczonych prognoz, ` +
      `${r.lessonPool.uniqueSymbolDays} różnych sytuacji (×${r.lessonPool.duplication.toLocaleString("pl-PL")}); ` +
      r.lessonPool.bySource.map((s) => `${SOURCE_PL[s.source] ?? s.source} ${s.rows}`).join(", ") +
      ".",
  );

  if (r.breaker) {
    lines.push("\n## Bezpiecznik wniosków");
    lines.push(`${r.breaker.off ? "WŁĄCZONY" : "wyłączony"}: ${r.breaker.reasonPl}.`);
  }

  if (r.calibration.length > 0) {
    lines.push("\n## Kalibracja pewności (horyzont 2 dni)");
    lines.push("| źródło | pewność | n | trafność | śr. wartość decyzji |");
    lines.push("|---|---|---:|---:|---:|");
    for (const c of sortCalibration(r.calibration))
      lines.push(
        `| ${SOURCE_PL[c.source] ?? c.source} | ${c.bucket} | ${c.n} | ${fmtHit(c.hitPct)} | ${fmtPln(c.avgPln)} |`,
      );
  }

  const q = r.dataQuality;
  lines.push("\n## Jakość danych");
  lines.push(
    `Prognozy: ${q.predictionsBySource.map((s) => `${SOURCE_PL[s.source] ?? s.source} ${s.rows}`).join(", ")}. ` +
      `Dni z AI bez „z wnioskami”: ${q.aiDaysWithoutLearned}. Z migawką wejścia: ${q.withFeatures}. ` +
      `„Z wnioskami”: ${q.learnedWithMeta} z wnioskami jako dane, ${q.learnedLegacy} odtworzonych ze zdań.`,
  );
  return lines.join("\n");
}

function episodeMd(e: EpisodeView): string {
  const parts = [
    `${e.label} ${e.side === "long" ? "kupno" : "krótka"} ${e.openedOn}→${e.closedOn ?? "otwarta"}`,
    `${fmtPln(e.pnl)}${e.shockPnl !== 0 ? ` (szok ${fmtPln(e.shockPnl)})` : ""}`,
    `pewność ${e.confidence}%, ${regimeLabel(e.regime)}, wyjście: ${EXIT_LABEL[e.exit]}`,
  ];
  let s = parts.join(" · ");
  if (e.rationale) s += `. Powód: ${mdCell(e.rationale)}`;
  if (e.counterpart)
    s += ` — AI bez wniosków: ${e.counterpart.direction} ${e.counterpart.confidence}%.`;
  if (e.lessons.length > 0) s += ` Wnioski: ${e.lessons.map((l) => `„${mdCell(l)}”`).join("; ")}`;
  return s;
}

/** Reguły z ustawień uzupełnione domyślnymi (FundRules w całości). */
export const fullRules = (partial: Partial<FundRules>): FundRules => ({
  ...DEFAULT_RULES,
  ...partial,
});
