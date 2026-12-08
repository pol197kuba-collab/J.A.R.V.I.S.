// MARKET GRID — migawka wejścia prognozy (market_predictions.features).
//
// Wszystko, na czym oparto prognozę, w chwili jej postawienia: wskaźniki,
// wkłady sygnałów, newsy (wydźwięk + nagłówki, które widział model), linia
// opisu dla modelu, miejsce w rankingu i dostępność w XTB. Dzięki temu
// diagnoza po fakcie odpowiada „czego model nie zauważył” i „który wskaźnik
// zawiódł”, a przyszłe algorytmy mogą się uczyć na pełnych danych zamiast
// odtwarzać je z notowań. Czysta logika, bez I/O.
import type { TechnicalOutlook } from "./signals";

/** Wersja migawki — zmiana kształtu = nowa wersja, stare wiersze zostają. */
export const FEATURES_VERSION = 1;

export type PredictionFeatures = {
  v: number;
  rsi: number | null;
  mom5: number | null;
  mom20: number | null;
  /** SMA20 vs SMA50, %. */
  smaSpreadPct: number | null;
  /** Cena vs SMA20, %. */
  distSma20Pct: number | null;
  range60: number | null;
  volatility: number | null;
  points: number;
  technical: { score: number; direction: string; confidence: number };
  drivers: Array<{ label: string; contribution: number }>;
  sentiment: { score: number | null; items: number };
  /** Wypadkowa techniki i newsów (prognoza „signals”). */
  combined: { score: number; direction: string; confidence: number };
  headlines: string[];
  /** Miejsce w rankingu siły sytuacji (1 = najmocniejsza), null = poza modelem. */
  rank: number | null;
  /** Linia opisu instrumentu dla modelu (bez sytuacji rynkowej). */
  modelLine: string | null;
  xtb: boolean;
};

const r = (v: number | null, digits = 2): number | null =>
  v === null || !Number.isFinite(v) ? null : Math.round(v * 10 ** digits) / 10 ** digits;

export function buildFeatures(input: {
  technical: TechnicalOutlook;
  sentimentScore: number | null;
  sentimentItems: number;
  combined: { score: number; direction: string; confidence: number };
  headlines: string[];
  rank: number | null;
  modelLine: string | null;
  xtb: boolean;
}): PredictionFeatures {
  const s = input.technical.signals;
  return {
    v: FEATURES_VERSION,
    rsi: r(s.rsi, 1),
    mom5: r(s.momentum5),
    mom20: r(s.momentum20),
    smaSpreadPct:
      s.sma20 !== null && s.sma50 !== null && s.sma50 !== 0
        ? r(((s.sma20 - s.sma50) / s.sma50) * 100)
        : null,
    distSma20Pct: r(s.distanceFromSma20),
    range60: r(s.rangePosition, 1),
    volatility: r(s.volatility, 1),
    points: s.points,
    technical: {
      score: input.technical.score,
      direction: input.technical.direction,
      confidence: input.technical.confidence,
    },
    drivers: input.technical.drivers.map((d) => ({
      label: d.label,
      contribution: Math.round(d.contribution * 10) / 10,
    })),
    sentiment: { score: input.sentimentScore, items: input.sentimentItems },
    combined: input.combined,
    headlines: input.headlines.slice(0, 4).map((h) => h.slice(0, 200)),
    rank: input.rank,
    modelLine: input.modelLine,
    xtb: input.xtb,
  };
}
