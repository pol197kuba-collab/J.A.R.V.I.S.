import { describe, expect, it } from "vitest";
import {
  breakerRowOf,
  shadowOf,
  BREAKER_MIN_PAIRS,
  capConfidence,
  lessonsBreaker,
  tradeValuePct,
  type BreakerRow,
} from "./breaker";

const NOW = Date.parse("2026-12-09T12:00:00Z");
const DAY = 86_400_000;

/** n par AI / AI z wnioskami z ostatnich dni; zmiana ceny −3% (spadek). */
function pairs(
  n: number,
  learned: BreakerRow["direction"],
  ai: BreakerRow["direction"],
  over: Partial<BreakerRow> = {},
): BreakerRow[] {
  const syms = ["BTC", "ETH", "SOL", "AAPL.US", "NVDA.US"];
  return Array.from({ length: n }, (_, i) => {
    const base = {
      symbol: syms[i % syms.length],
      madeAt: new Date(NOW - (2 + Math.floor(i / syms.length)) * DAY).toISOString(),
      confidence: 70,
      actualChangePct: -3,
      hadLessons: true,
      ...over,
    };
    return [
      { ...base, source: "ai_learned" as const, direction: learned },
      { ...base, source: "ai" as const, direction: ai },
    ];
  }).flat();
}

describe("lessonsBreaker", () => {
  it("wnioski przegrywają z AI w 10 dniach → gra bez wniosków", () => {
    // AI grało spadek (trafnie), z wnioskami — „bez zmian” (0 zł)
    const s = lessonsBreaker(pairs(BREAKER_MIN_PAIRS, "flat", "down"), NOW);
    expect(s.off).toBe(true);
    expect(s.pairs).toBe(BREAKER_MIN_PAIRS);
    expect(s.learnedPct).toBe(0);
    expect(s.aiPct).toBeGreaterThan(0);
    expect(s.reasonPl).toContain("gra bez wniosków");
  });

  it("wnioski wygrywają albo remisują → grają", () => {
    expect(lessonsBreaker(pairs(20, "down", "flat"), NOW).off).toBe(false);
    expect(lessonsBreaker(pairs(20, "down", "down"), NOW).off).toBe(false);
  });

  it("za mało par albo pary bez wniosków się nie liczą (wnioski wracają na próbę)", () => {
    expect(lessonsBreaker(pairs(BREAKER_MIN_PAIRS - 1, "flat", "down"), NOW).off).toBe(false);
    const noLessons = lessonsBreaker(pairs(30, "flat", "down", { hadLessons: false }), NOW);
    expect(noLessons.off).toBe(false);
    expect(noLessons.pairs).toBe(0);
  });

  it("liczy tylko okno 10 dni", () => {
    const old = pairs(30, "flat", "down").map((r) => ({
      ...r,
      madeAt: new Date(Date.parse(r.madeAt) - 20 * DAY).toISOString(),
    }));
    expect(lessonsBreaker(old, NOW).pairs).toBe(0);
  });

  it("wartość zagrania: pewność × ruch w kierunku prognozy po kosztach", () => {
    // krypto: koszt 0,4%; spadek 3%, short z pewnością 50% → 0,5 × 2,6
    expect(
      tradeValuePct({ symbol: "BTC", direction: "down", confidence: 50, actualChangePct: -3 }),
    ).toBeCloseTo(1.3, 5);
    expect(
      tradeValuePct({ symbol: "BTC", direction: "flat", confidence: 90, actualChangePct: 5 }),
    ).toBe(0);
  });
});

describe("capConfidence", () => {
  it("z wnioskami nie bardziej pewne niż AI", () => {
    expect(capConfidence(85, 60)).toBe(60);
    expect(capConfidence(40, 60)).toBe(40);
    expect(capConfidence(85, null)).toBe(85);
  });
});

describe("próba wniosków na sucho", () => {
  it("za mało par → próba bez pieniędzy, nie wyłączenie", () => {
    const s = lessonsBreaker(pairs(3, "flat", "down"), NOW);
    expect(s.off).toBe(false);
    expect(s.shadow).toBe(true);
    expect(s.reasonPl).toContain("bez pieniędzy");
  });

  it("dość par → bez próby", () => {
    expect(lessonsBreaker(pairs(BREAKER_MIN_PAIRS, "down", "down"), NOW).shadow).toBe(false);
  });

  it("wiersz próby liczy się cieniem, nie werdyktem AI", () => {
    const row = breakerRowOf({
      source: "ai_learned",
      symbol: "BTC",
      madeAt: "2026-12-08T12:00:00Z",
      direction: "down",
      confidence: 60,
      actualChangePct: -3,
      lessons: ["wniosek"],
      lessonsOff: { off: false, shadow: { direction: "flat", confidence: 40 } },
    })!;
    expect(row.direction).toBe("flat");
    expect(row.confidence).toBe(40);
    expect(row.hadLessons).toBe(true);
  });

  it("wiersz z wyłączonymi wnioskami (bez cienia) nie widział wniosków", () => {
    const row = breakerRowOf({
      source: "ai_learned",
      symbol: "BTC",
      madeAt: "2026-12-08T12:00:00Z",
      direction: "down",
      confidence: 60,
      actualChangePct: -3,
      lessons: ["wniosek"],
      lessonsOff: { off: true },
    })!;
    expect(row.hadLessons).toBe(false);
    expect(row.direction).toBe("down");
  });

  it("shadowOf odrzuca śmieci z bazy", () => {
    expect(shadowOf(null)).toBeNull();
    expect(shadowOf({ shadow: { direction: "sideways", confidence: 1 } })).toBeNull();
    expect(shadowOf({ shadow: { direction: "up", confidence: 55 } })).toEqual({
      direction: "up",
      confidence: 55,
    });
  });
});
