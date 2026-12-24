import { describe, expect, it } from "vitest";
import { makeDb } from "@/lib/agents/runtime.testkit";
import { hashWidgetKey, newWidgetKey, saveWidgetFeed } from "./feed.server";

describe("klucz widgetów", () => {
  it("skrót to SHA-256 w hex — tak samo liczy go funkcja widget_feed w bazie", async () => {
    expect(await hashWidgetKey("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("każdy klucz jest inny", () => {
    expect(newWidgetKey()).toMatch(/^jwk_[0-9a-f]{64}$/);
    expect(newWidgetKey()).not.toBe(newWidgetKey());
  });
});

describe("saveWidgetFeed", () => {
  it("błąd bazy przerywa zapis, żeby przebieg joba był czerwony", async () => {
    const { db } = makeDb(() => ({ data: null, error: { message: "brak tabeli" } }));
    await expect(saveWidgetFeed(db as never, "u1", "commute", { legs: [] })).rejects.toThrow(
      "brak tabeli",
    );
  });
});
