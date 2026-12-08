import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { addDays, DEFAULT_RULES } from "@/lib/fund/engine";
import { buildFund } from "@/lib/fund/fund";
import { DiagnosisReportView } from "@/components/jarvis/markets/DiagnosisPanel";
import { buildDiagnosis, type DiagPrediction } from "./diagnosis";

describe("DiagnosisReportView", () => {
  it("renderuje raport bez błędów (gracz, okno, gwałtowny ruch, A/B, wnioski)", () => {
    const start = "2026-10-01";
    const closes = new Map([
      [
        "NVDA.US",
        Array.from({ length: 40 }, (_, i) => ({
          date: addDays(start, i),
          close: (i < 32 ? 100 : 90) * (i % 2 ? 0.997 : 1.003),
        })),
      ],
      ["USDPLN", Array.from({ length: 40 }, (_, i) => ({ date: addDays(start, i), close: 4 }))],
    ]);
    const base = {
      symbol: "NVDA.US",
      horizonDays: 2,
      confidence: 55,
      regime: "uptrend",
      outcome: "miss",
      actualChangePct: -10,
      stale: false,
      lessons: null,
      lessonsMeta: null,
      features: { rsi: 61, mom5: 2.1 },
      model: "m",
    };
    const predictions: DiagPrediction[] = [
      {
        ...base,
        id: "w",
        source: "ai_learned",
        madeOn: addDays(start, 30),
        direction: "up",
        rationale: "trend",
        lessons: [
          "Sytuacja „trend wzrostowy”: prognozy wzrostu trafiły 9 z 12 razy (75%; ostrożnie liczone 55% wobec 33% — tak często rynek w tej sytuacji tak kończył, 2 tyg.) — lepiej niż sam rynek — ten typ prognozy w tej sytuacji działa.",
        ],
      },
      {
        ...base,
        id: "a",
        source: "ai",
        madeOn: addDays(start, 30),
        direction: "flat",
        rationale: "słabo",
        outcome: "hit",
      },
    ];
    const rules = { ...DEFAULT_RULES, stopSigma: null, takeSigma: null };
    const run = buildFund(
      predictions.map((p) => ({
        id: p.id,
        symbol: p.symbol,
        source: p.source,
        made_on: p.madeOn,
        direction: p.direction,
        confidence: p.confidence,
        rationale_pl: p.rationale,
        horizon_days: 2,
      })),
      closes,
      addDays(start, 39),
      new Map(),
      () => rules,
    )!;
    const report = buildDiagnosis({
      asOf: addDays(start, 39),
      run,
      closes,
      predictions,
      news: [
        {
          title: "Skandal",
          publishedAt: `${addDays(start, 32)}T09:00:00Z`,
          symbols: ["NVDA.US"],
          impact: "bearish",
          impactScore: -80,
        },
      ],
      rulesFor: () => rules,
    });
    const html = renderToStaticMarkup(createElement(DiagnosisReportView, { r: report }));
    expect(html).toContain("Ustalenia");
    expect(html).toContain("NVIDIA");
    expect(html).toContain("Skandal");
    expect(html).toContain("Wnioski vs AI bez nich");
    expect(report.lessons[0].legacy).toBe(true);
  });
});
