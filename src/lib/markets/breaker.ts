// MARKET GRID — bezpiecznik wniosków. Czysta logika, bez I/O.
//
// „AI z wnioskami” to ten sam model co „AI”, plus wnioski w prompcie. Gdy w
// ostatnich BREAKER_DAYS dniach wnioski kosztowały (zagrania „z wnioskami”
// dały mniej niż te same zagrania AI), typer gra bez wniosków: werdykt
// „z wnioskami” = werdykt AI, bez drugiego wywołania modelu. Diagnoza
// 2026-12-09: wnioski ciągnęły −169 tys. zł wartości decyzji przez tygodnie,
// a nic ich nie zatrzymało.
//
// Liczą się tylko pary, w których model „z wnioskami” wnioski WIDZIAŁ — więc
// gdy bezpiecznik działa, kolejne dni go nie podtrzymują; kiedy stare pary
// wyjdą z okna, wnioski wracają na próbę, a po BREAKER_MIN_PAIRS nowych parach
// znów są oceniane. Bez osobnego stanu w bazie: decyzja wynika z prognoz.
//
// Wartość zagrania = pewność/100 × (ruch w kierunku prognozy − koszty), „bez
// zmian” = 0 — ta sama miara co wnioski w zł (lessons.ts), ważona stawką,
// bo fundusz stawia więcej przy większej pewności.

import { roundTripCostPct } from "./lessons";

export const BREAKER_DAYS = 10;
/** Od ilu par (instrument × dzień) porównanie się liczy. */
export const BREAKER_MIN_PAIRS = 15;

export type BreakerRow = {
  source: "ai" | "ai_learned";
  symbol: string;
  madeAt: string;
  direction: "up" | "down" | "flat";
  confidence: number;
  actualChangePct: number;
  /** Czy model widział wnioski (ai_learned; dla ai bez znaczenia). */
  hadLessons: boolean;
};

export type BreakerState = {
  /** true = graj bez wniosków. */
  off: boolean;
  pairs: number;
  /** Suma wartości zagrań w % stawki (pewność × ruch po kosztach). */
  learnedPct: number;
  aiPct: number;
  days: number;
  reasonPl: string;
};

export function tradeValuePct(
  r: Pick<BreakerRow, "direction" | "confidence" | "actualChangePct" | "symbol">,
): number {
  if (r.direction === "flat") return 0;
  const move = r.direction === "up" ? r.actualChangePct : -r.actualChangePct;
  return (Math.min(100, Math.max(0, r.confidence)) / 100) * (move - roundTripCostPct(r.symbol));
}

const fmt = (v: number) =>
  `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toLocaleString("pl-PL", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })}%`;

/**
 * @param rows rozliczone prognozy głównego horyzontu, ai i ai_learned
 * @param now  „teraz” w ms
 */
export function lessonsBreaker(rows: BreakerRow[], now: number): BreakerState {
  const since = now - BREAKER_DAYS * 86_400_000;
  const latest = new Map<string, BreakerRow>();
  for (const r of rows) {
    if (!Number.isFinite(r.actualChangePct) || Date.parse(r.madeAt) < since) continue;
    // jedna prognoza na źródło, instrument i dzień — ostatnia
    const key = `${r.source}|${r.symbol}|${r.madeAt.slice(0, 10)}`;
    const prev = latest.get(key);
    if (!prev || prev.madeAt < r.madeAt) latest.set(key, r);
  }
  let pairs = 0;
  let learnedPct = 0;
  let aiPct = 0;
  for (const [key, l] of latest) {
    if (l.source !== "ai_learned" || !l.hadLessons) continue;
    const ai = latest.get(`ai${key.slice("ai_learned".length)}`);
    if (!ai) continue;
    pairs += 1;
    learnedPct += tradeValuePct(l);
    aiPct += tradeValuePct(ai);
  }
  const off = pairs >= BREAKER_MIN_PAIRS && learnedPct < aiPct;
  const reasonPl =
    pairs < BREAKER_MIN_PAIRS
      ? `za mało par z wnioskami w ${BREAKER_DAYS} dniach (${pairs} z ${BREAKER_MIN_PAIRS}) — wnioski grają`
      : off
        ? `w ${BREAKER_DAYS} dniach z wnioskami ${fmt(learnedPct)} wobec ${fmt(aiPct)} bez nich (${pairs} par) — gra bez wniosków`
        : `w ${BREAKER_DAYS} dniach z wnioskami ${fmt(learnedPct)} wobec ${fmt(aiPct)} bez nich (${pairs} par) — wnioski grają`;
  return {
    off,
    pairs,
    learnedPct: Math.round(learnedPct * 100) / 100,
    aiPct: Math.round(aiPct * 100) / 100,
    days: BREAKER_DAYS,
    reasonPl,
  };
}

/** Pewność „z wnioskami” nigdy ponad pewność AI dla tego samego instrumentu. */
export const capConfidence = (learned: number, ai: number | null | undefined): number =>
  ai === null || ai === undefined ? learned : Math.min(learned, ai);
