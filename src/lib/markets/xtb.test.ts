import { describe, expect, it } from "vitest";
import { xtbName } from "@/lib/advisor/plan";
import { MARKET_ASSETS } from "./assets";
import { isXtbTradable, parseSymbolList, xtbOrderHint, XTB_INSTRUMENTS } from "./xtb";

describe("instrumenty XTB", () => {
  it("lista XTB zawiera tylko instrumenty, które monitorujemy", () => {
    const known = new Set(MARKET_ASSETS.map((a) => a.symbol));
    for (const symbol of Object.keys(XTB_INSTRUMENTS)) expect(known.has(symbol), symbol).toBe(true);
  });

  it("ETF-y z USA domyślnie poza listą, dopisane ręcznie — w grze", () => {
    expect(isXtbTradable("SPY.US")).toBe(false);
    expect(isXtbTradable("SPY.US", { extra: ["SPY.US"] })).toBe(true);
    expect(isXtbTradable("BTC")).toBe(true);
    expect(isXtbTradable("BTC", { exclude: ["BTC"] })).toBe(false);
  });

  it("forma zlecenia: kupno akcji bez dźwigni = akcje; spadek albo dźwignia = CFD", () => {
    expect(xtbOrderHint("NVDA.US", "up", false)).toEqual({ ticker: "NVDA.US", form: "akcje" });
    expect(xtbOrderHint("NVDA.US", "down", false)).toEqual({ ticker: "NVDA.US", form: "cfd" });
    expect(xtbOrderHint("ETFBW20.PL", "down", false)).toBeNull();
    expect(xtbOrderHint("BTC", "up", true)).toEqual({ ticker: "BITCOIN", form: "cfd" });
  });

  it("Doradca używa tych samych nazw co lista XTB", () => {
    expect(xtbName("BTC")).toBe("BITCOIN");
    expect(xtbName("SPX")).toBe("US500");
    expect(xtbName("AAPL.US")).toBe("AAPL.US");
  });

  it("lista symboli z pola tekstowego", () => {
    expect(parseSymbolList("bnb, sol ;AVAX  sol")).toEqual(["BNB", "SOL", "AVAX"]);
    expect(parseSymbolList(["spy.us", 3, "<x>"])).toEqual(["SPY.US"]);
  });
});
