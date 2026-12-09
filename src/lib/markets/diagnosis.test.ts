import { describe, expect, it } from "vitest";
import {
  addDays,
  DEFAULT_RULES,
  HORIZON_EXIT_REASON,
  STOP_LOSS_REASON,
  type FundRules,
} from "@/lib/fund/engine";
import { buildFund } from "@/lib/fund/fund";
import type { PricePoint } from "./series";
import {
  abCategory,
  buildDiagnosis,
  decisionPln,
  diagnosisMarkdown,
  exitKindOf,
  followsLesson,
  lessonApplies,
  lessonStance,
  sortCalibration,
  type DiagPrediction,
} from "./diagnosis";
import type { LessonMeta } from "./lessons";

const START = "2026-10-01";
const series = (closes: number[]): PricePoint[] =>
  closes.map((close, i) => ({ date: addDays(START, i), close }));

/** Spokojne wahania ±0,3%, potem dzień krachu (−10%) i spokój. */
const N = 40;
const CRASH = 32;
const calm = (base: number) =>
  Array.from({ length: N }, (_, i) => {
    const wiggle = 1 + (i % 2 === 0 ? 0.003 : -0.003);
    return i < CRASH ? base * wiggle : base * 0.9 * wiggle;
  });

const RULES: FundRules = { ...DEFAULT_RULES, maxLeverage: 1, stopSigma: null, takeSigma: null };

const lesson: LessonMeta = {
  key: "pnl|uptrend|equity|up|+",
  kind: "pnl",
  regime: "uptrend",
  assetClass: "equity",
  direction: "up",
  sign: 1,
  cases: 20,
  weeks: 3,
  rate: 0.01,
  shrunkRate: 0.008,
};

function pred(
  p: Partial<DiagPrediction> & Pick<DiagPrediction, "id" | "source" | "madeOn">,
): DiagPrediction {
  return {
    symbol: "NVDA.US",
    horizonDays: 2,
    direction: "up",
    confidence: 55,
    rationale: `powód ${p.id}`,
    regime: "uptrend",
    outcome: "miss",
    actualChangePct: -10,
    stale: false,
    lessons: null,
    lessonsMeta: null,
    features: null,
    model: "m",
    ...p,
  };
}

describe("klocki diagnozy", () => {
  it("co wnioski zmieniły w decyzji", () => {
    expect(
      abCategory({ direction: "up", confidence: 60 }, { direction: "up", confidence: 65 }),
    ).toBe("same");
    expect(
      abCategory({ direction: "up", confidence: 85 }, { direction: "up", confidence: 60 }),
    ).toBe("bolder");
    expect(
      abCategory({ direction: "up", confidence: 40 }, { direction: "up", confidence: 60 }),
    ).toBe("timid");
    expect(
      abCategory({ direction: "down", confidence: 60 }, { direction: "up", confidence: 60 }),
    ).toBe("flip");
    expect(
      abCategory({ direction: "flat", confidence: 60 }, { direction: "up", confidence: 60 }),
    ).toBe("to_flat");
    expect(
      abCategory({ direction: "up", confidence: 60 }, { direction: "flat", confidence: 60 }),
    ).toBe("from_flat");
  });

  it("sposób wyjścia z powodu transakcji", () => {
    expect(exitKindOf(STOP_LOSS_REASON, true)).toBe("stop");
    expect(exitKindOf(HORIZON_EXIT_REASON, true)).toBe("horizon");
    expect(exitKindOf("Model: wycofaj się", false)).toBe("alarm");
    expect(exitKindOf("uzasadnienie prognozy", true)).toBe("signal");
  });

  it("wartość decyzji: stawka × ruch − koszty; „bez zmian” = 0; nierozliczona = null", () => {
    const up = decisionPln(
      { symbol: "NVDA.US", direction: "up", confidence: 50, actualChangePct: 2 },
      RULES,
    );
    // 20% × 0,5 × 100 000 × (2% − 0,3% kosztów)
    expect(up).toBeCloseTo(10_000 * (0.02 - 0.003), 5);
    const down = decisionPln(
      { symbol: "NVDA.US", direction: "down", confidence: 50, actualChangePct: 2 },
      RULES,
    );
    expect(down).toBeLessThan(0);
    expect(
      decisionPln(
        { symbol: "NVDA.US", direction: "flat", confidence: 50, actualChangePct: 5 },
        RULES,
      ),
    ).toBe(0);
    expect(
      decisionPln(
        { symbol: "NVDA.US", direction: "up", confidence: 50, actualChangePct: null },
        RULES,
      ),
    ).toBeNull();
  });

  it("czy wniosek dotyczy prognozy i czy go posłuchano", () => {
    expect(lessonApplies(lesson, "uptrend", "NVDA.US")).toBe(true);
    expect(lessonApplies(lesson, "uptrend", "BTC")).toBe(false);
    expect(lessonApplies(lesson, "downtrend", "NVDA.US")).toBe(false);
    const st = lessonStance(lesson);
    expect(st).toEqual({ act: "take", direction: "up" });
    expect(followsLesson(st!, "up")).toBe(true);
    const avoid = lessonStance({ ...lesson, sign: -1 });
    expect(followsLesson(avoid!, "up")).toBe(false);
    expect(followsLesson(avoid!, "flat")).toBe(true);
  });
});

describe("buildDiagnosis — krach jednej spółki", () => {
  const closes = new Map<string, PricePoint[]>([
    ["NVDA.US", series(calm(100))],
    ["USDPLN", series(Array.from({ length: N }, () => 4))],
    ["EURPLN", series(Array.from({ length: N }, () => 4.3))],
  ]);
  const crashDay = addDays(START, CRASH);
  const signalDay = addDays(START, CRASH - 2);
  // ten sam dzień: z wnioskami kupuje (wniosek „kupno w trendzie zarabia”), AI odpuszcza
  const predictions: DiagPrediction[] = [
    pred({
      id: "w0",
      source: "ai_learned",
      madeOn: addDays(START, 2),
      direction: "flat",
      outcome: "hit",
      actualChangePct: 0,
    }),
    pred({
      id: "w1",
      source: "ai_learned",
      madeOn: signalDay,
      lessons: ["Sytuacja „trend wzrostowy, akcje”: kupno…"],
      lessonsMeta: [lesson],
    }),
    pred({ id: "a1", source: "ai", madeOn: signalDay, direction: "flat", outcome: "hit" }),
    pred({ id: "s1", source: "signals", madeOn: signalDay, direction: "flat", outcome: "hit" }),
  ];
  const run = buildFund(
    predictions.map((p) => ({
      id: p.id,
      symbol: p.symbol,
      source: p.source,
      made_on: p.madeOn,
      direction: p.direction,
      confidence: p.confidence,
      rationale_pl: p.rationale,
      horizon_days: p.horizonDays,
    })),
    closes,
    addDays(START, N - 1),
    new Map(),
    () => RULES,
  )!;
  const report = buildDiagnosis({
    asOf: addDays(START, N - 1),
    run,
    closes,
    predictions,
    news: [
      {
        title: "Skandal księgowy w NVIDII",
        publishedAt: `${crashDay}T08:00:00Z`,
        symbols: ["NVDA.US"],
        impact: "bearish",
        impactScore: -90,
      },
    ],
    rulesFor: () => RULES,
  });

  it("strata od szczytu trafia na NVIDIĘ, jako gwałtowny ruch, z nagłówkiem dnia", () => {
    const p = report.players.find((x) => x.key === "ai_learned")!;
    expect(p.drawdownPct).toBeLessThan(-1);
    const w = p.windows.find((x) => x.key === "since_peak")!;
    expect(w).toBeDefined();
    expect(w.change).toBeLessThan(0);
    const nvda = w.bySymbol.find((s) => s.key === "NVDA.US")!;
    expect(nvda.pnl).toBeLessThan(0);
    // wynik instrumentów + „inne” = zmiana wyceny
    expect(Math.abs(w.otherPln)).toBeLessThan(5);
    expect(w.shocks.count).toBe(1);
    expect(w.shocks.top[0].date).toBe(crashDay);
    expect(w.shocks.top[0].headlines[0]).toContain("Skandal");
    expect(w.worst[0].counterpart?.direction).toBe("flat");
  });

  it("A/B: wnioski kazały zagrać — strata wobec AI, przypisana wnioskowi", () => {
    expect(report.ab.pairs).toBe(1);
    expect(report.ab.categories[0].key).toBe("from_flat");
    expect(report.ab.deltaPln).toBeLessThan(0);
    const l = report.lessons.find((x) => x.key === lesson.key)!;
    expect(l.applied).toBe(1);
    expect(l.followed).toBe(1);
    expect(l.aiAlreadyFollowed).toBe(0);
    expect(l.deltaPln).toBeLessThan(0);
    expect(l.legacy).toBe(false);
  });

  it("pula wniosków: tylko AI bez wniosków (jak typer od 2026-12-09)", () => {
    expect(report.lessonPool.rows).toBe(1);
    expect(report.lessonPool.uniqueSymbolDays).toBe(1);
    expect(report.lessonPool.bySource).toEqual([{ source: "ai", rows: 1 }]);
  });

  it("bezpiecznik w raporcie: za mało par — wnioski grają", () => {
    expect(report.breaker?.off).toBe(false);
    expect(report.breaker?.reasonPl).toContain("za mało par");
    expect(diagnosisMarkdown(report)).toContain("## Bezpiecznik wniosków");
  });

  it("ustalenia i markdown", () => {
    expect(report.findings.length).toBeGreaterThan(0);
    expect(report.findings[0].severity).toBe("high");
    const md = diagnosisMarkdown(report);
    expect(md).toContain("# Diagnoza botów");
    expect(md).toContain("NVIDIA");
    expect(md).toContain("Skandal księgowy");
  });
});

describe("kalibracja", () => {
  it("pewność od najniższej, nie alfabetycznie (raporty sprzed poprawki też)", () => {
    const rows = [
      { source: "ai_learned", bucket: "75–89% (duża dźwignia)" },
      { source: "ai_learned", bucket: "60–74% (mała dźwignia)" },
      { source: "ai", bucket: "90–100% (pełna dźwignia)" },
      { source: "ai_learned", bucket: "< 60% (bez dźwigni)" },
    ];
    expect(sortCalibration(rows).map((r) => `${r.source} ${r.bucket.slice(0, 5)}`)).toEqual([
      "ai 90–10",
      "ai_learned < 60%",
      "ai_learned 60–74",
      "ai_learned 75–89",
    ]);
  });
});
