import { describe, expect, it } from "vitest";
import { commuteWidgetLeg, fundWidgetLine, widgetTaskText } from "./feed";

describe("fundWidgetLine", () => {
  it("sortuje od najlepszego, liczy zł od kapitału startowego i oznacza graczy odniesienia", () => {
    const line = fundWidgetLine({
      start: "2026-11-01",
      players: [
        {
          key: "monkey",
          label: "Małpa",
          returnPct: -14.226,
          trades: 382,
          kind: "random",
          navPln: 85_774,
          dayPct: 0.04,
        },
        {
          key: "ai_7d",
          label: "AI 7 dni",
          returnPct: 38.72,
          trades: 257,
          kind: "source",
          navPln: 138_722,
          dayPct: -1.26,
        },
        { key: "ai", label: "AI", returnPct: 12.48, trades: 333, kind: "source" },
      ],
    });
    expect(line.players.map((p) => p.name)).toEqual(["AI 7 dni", "AI", "Małpa"]);
    expect(line.players[0]).toEqual({
      name: "AI 7 dni",
      pct: 38.7,
      pln: 38_722,
      day: -1.3,
      trades: 257,
      ref: false,
    });
    expect(line.players[1].pln).toBe(12_480);
    expect(line.players[1].day).toBeNull();
    expect(line.players[2].ref).toBe(true);
  });
});

describe("commuteWidgetLeg", () => {
  it("zaokrągla minuty, skraca utrudnienia do dwóch i pomija objazd bez zysku", () => {
    const leg = commuteWidgetLeg(
      "to",
      {
        departHm: "06:00",
        arriveHm: "06:41",
        durationMin: 40.6,
        typicalMin: 33,
        delayMin: 7.4,
        leaveByHm: null,
        arriveByHm: null,
        incidents: [
          { label: "Korek", where: "S8, Konotopa → Puławska", delayMin: 6.2 },
          { label: "Roboty", where: "A2", delayMin: null },
          { label: "Wypadek", where: "S2", delayMin: 3 },
        ],
        detour: { via: ["S2"], durationMin: 41, savesMin: 0.4, avoidsIncident: false },
      },
      { live: true, date: "2026-12-18" },
    );
    expect(leg).toMatchObject({
      dir: "to",
      depart: "06:00",
      min: 41,
      delay: 7,
      live: true,
      detour: null,
    });
    expect(leg.incidents).toEqual([
      { what: "Korek · S8, Konotopa → Puławska", delay: 6 },
      { what: "Roboty · A2", delay: null },
    ]);
  });
});

describe("widgetTaskText", () => {
  const access = { url: "https://baza.test", publishableKey: "sb_pub", key: "jwk_tajny" };

  it("każdy widget czyta tylko swój zestaw danych z bazy, nie z logu przebiegu", () => {
    for (const name of ["commute", "fund"] as const) {
      const text = widgetTaskText(name, access);
      expect(text).toContain("https://baza.test/rest/v1/rpc/widget_feed");
      expect(text).toContain(`{"p_key":"jwk_tajny","p_name":"${name}"}`);
      expect(text).not.toContain("/logs");
    }
  });
});
