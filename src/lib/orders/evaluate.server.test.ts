import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/notifications/notify.server", () => ({
  notifyOwner: vi.fn(async () => ({ error: null })),
}));

import { notifyOwner } from "@/lib/notifications/notify.server";
import { makeDb } from "@/lib/agents/runtime.testkit";
import { evaluateStandingOrders } from "./evaluate.server";

const SUNDAY = new Date("2026-09-20T18:00:00Z");

/** Baza z jednym rozkazem „spadek o 5%” i piątkowym spadkiem o 10%. */
const db = (reportedDate: string | null) =>
  makeDb((table) => {
    if (table === "standing_orders") {
      return {
        data: [
          {
            id: "o1",
            owner_id: "u1",
            subject_kind: "market",
            subject: "AAPL",
            condition: "change_pct_down",
            threshold: "5",
            window_days: 1,
            cooldown_hours: 24,
            phrase: null,
            is_enabled: true,
            expires_at: null,
            last_triggered_at: "2026-09-18T20:00:00Z",
            trigger_count: 1,
          },
        ],
        error: null,
      };
    }
    if (table === "market_quotes") {
      return {
        data: [
          { quote_date: "2026-09-17", close: 100 },
          { quote_date: "2026-09-18", close: 90 },
        ],
        error: null,
      };
    }
    if (table === "notifications") {
      return { data: reportedDate ? { payload: { value_date: reportedDate } } : null, error: null };
    }
    return undefined;
  }).db;

beforeEach(() => vi.mocked(notifyOwner).mockClear());

describe("evaluateStandingOrders — weekend", () => {
  it("nie powtarza w niedzielę piątkowego ruchu", async () => {
    const run = await evaluateStandingOrders(db("2026-09-18"), "market", SUNDAY);
    expect(run).toMatchObject({ checked: 1, triggered: 0, errors: [] });
    expect(notifyOwner).not.toHaveBeenCalled();
  });

  it("melduje, gdy poprzedni meldunek dotyczył wcześniejszego dnia", async () => {
    const run = await evaluateStandingOrders(db("2026-09-17"), "market", SUNDAY);
    expect(run.triggered).toBe(1);
    expect(notifyOwner).toHaveBeenCalledTimes(1);
  });
});
