import { describe, expect, it } from "vitest";
import { navStats, rangeUseful, sliceNav } from "./navRange";

const nav = Array.from({ length: 40 }, (_, i) => {
  const d = new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10);
  return { date: d, a: 100_000 + i * 100, b: 100_000 - i * 50 };
});

describe("sliceNav", () => {
  it("keeps the last N calendar days counted from the last row", () => {
    const s = sliceNav(nav, "7d");
    expect(s).toHaveLength(7);
    expect(s[s.length - 1].date).toBe(nav[39].date);
  });
  it("returns everything for 'all'", () => {
    expect(sliceNav(nav, "all")).toHaveLength(40);
  });
  it("keeps at least two rows across a gap", () => {
    const gappy = [nav[0], nav[30]];
    expect(sliceNav(gappy, "7d")).toHaveLength(2);
    const three = [nav[0], nav[1], nav[30]];
    expect(sliceNav(three, "7d")).toEqual([nav[1], nav[30]]);
  });
  it("tells when a range changes nothing", () => {
    expect(rangeUseful(nav.slice(0, 5), "7d")).toBe(false);
    expect(rangeUseful(nav, "30d")).toBe(true);
  });
});

describe("navStats", () => {
  it("measures change, high and low of one player", () => {
    const s = navStats(sliceNav(nav, "7d"), "b")!;
    expect(s.first).toBe(100_000 - 33 * 50);
    expect(s.last).toBe(100_000 - 39 * 50);
    expect(s.changePln).toBe(-300);
    expect(s.highOn).toBe(nav[33].date);
    expect(s.lowOn).toBe(nav[39].date);
  });
  it("needs two points", () => {
    expect(navStats([nav[0]], "a")).toBeNull();
    expect(navStats(nav, "missing")).toBeNull();
  });
});
