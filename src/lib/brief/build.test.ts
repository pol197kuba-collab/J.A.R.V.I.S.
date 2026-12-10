import { describe, expect, it } from "vitest";
import { bodyRejection, isUsableGreeting, parseParts, spokenLimit } from "./build.server";

// Model zwraca POWITANIE i BRIEFING w jednej odpowiedzi, bo mają różne
// reguły: jedno wolno napisać swobodnie, drugiego nie wolno skrócić.
// Wszystko, co może pójść nie tak, idzie nie tak właśnie na tym szwie.

describe("parseParts", () => {
  it("rozdziela odpowiedź po znacznikach", () => {
    const got = parseParts("POWITANIE: Witam, Panie Sławiński.\nBRIEFING: Rynki spokojne.");
    expect(got).toEqual({ greeting: "Witam, Panie Sławiński.", body: "Rynki spokojne." });
  });

  it("odrzuca odpowiedź bez znacznika — wtedy wraca wersja z liczb", () => {
    // Model, który zignorował układ, mógł zignorować też resztę zasad.
    expect(parseParts("Witam, Panie Sławiński. Rynki spokojne.")).toBeNull();
    expect(parseParts("POWITANIE: Witam.")).toBeNull();
  });

  it("odrzuca odwróconą kolejność i puste kawałki", () => {
    expect(parseParts("BRIEFING: Rynki.\nPOWITANIE: Witam.")).toBeNull();
    expect(parseParts("POWITANIE:\nBRIEFING: Rynki.")).toBeNull();
  });
});

describe("isUsableGreeting", () => {
  it("przyjmuje krótsze powitanie niż oryginał", () => {
    // Inaczej niż treść, powitanie WOLNO skrócić — zwięzłe bywa lepsze.
    expect(isUsableGreeting("Witam, Panie Sławiński. Piękny dzień.")).toBe(true);
  });

  it("odrzuca drugi briefing w miejscu powitania", () => {
    expect(isUsableGreeting("Witam. ".repeat(60))).toBe(false);
  });

  it("odrzuca listę i markdown", () => {
    expect(isUsableGreeting("- Witam, Panie Sławiński.")).toBe(false);
  });
});

// Etap 2: przepisanie briefingu przez model zostawia wiersz w księdze.
describe("polishBrief — księga llm_usage", () => {
  it("Gemini: klucz w nagłówku, wiersz z modułem brief", async () => {
    const { vi } = await import("vitest");
    const { makeDb } = await import("@/lib/agents/runtime.testkit");
    const { polishBrief } = await import("./build.server");
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: "POWITANIE: Dzień dobry, Panie Sławiński.\nBRIEFING: Rynki spokojne, paliwo bez zmian.",
                },
              ],
            },
          },
        ],
        usageMetadata: { promptTokenCount: 200, candidatesTokenCount: 30 },
      }),
      text: async () => "",
    });
    vi.stubGlobal("fetch", fetchMock);
    const { db, calls } = makeDb(() => undefined);

    const got = await polishBrief(
      { greeting: "Dzień dobry.", body: "Rynki spokojne, paliwo bez zmian." },
      { anthropicApiKey: null, geminiApiKey: "tajny" },
      { db, ownerId: "u1", module: "brief", purpose: "polish" },
    );
    vi.unstubAllGlobals();

    expect(got.generatedBy).toBe("model:gemini-3.8-flash");
    expect(String(fetchMock.mock.calls[0][0])).not.toContain("tajny");
    // Myślenie schodzi z limitu odpowiedzi — bez tego briefing wracał ucięty.
    const sent = JSON.parse(String(fetchMock.mock.calls[0][1].body));
    expect(sent.generationConfig.thinkingConfig).toEqual({ thinkingLevel: "low" });
    const row = calls.find((c) => c.table === "llm_usage")?.ops[0].args[0];
    expect(row).toMatchObject({ module: "brief", purpose: "polish", tokens_input: 200 });
  });
});

// W8 (etap 6b): briefing 13.11 wyszedł „z samych liczb”, choć oba klucze
// modeli były ustawione — przepisanie padło po cichu. Powód ma wracać do
// wołającego, żeby job mógł go pokazać.
describe("polishBrief — powód powrotu do samych liczb", () => {
  it("pusta odpowiedź modelu → generatedBy facts i powód z nazwą modelu", async () => {
    const { vi } = await import("vitest");
    const { polishBrief } = await import("./build.server");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [] }, finishReason: "MAX_TOKENS" }],
          usageMetadata: { promptTokenCount: 200, candidatesTokenCount: 0 },
        }),
        text: async () => "",
      }),
    );
    const got = await polishBrief(
      { greeting: "Dzień dobry.", body: "Rynki spokojne, paliwo bez zmian." },
      { anthropicApiKey: null, geminiApiKey: "k" },
    );
    vi.unstubAllGlobals();
    expect(got.generatedBy).toBe("facts");
    expect(got.fallbackReasons).toEqual(["gemini-3.8-flash: pusta odpowiedź"]);
  });
});

// Grudzień 2026: przepisanie było odrzucane w co drugim przebiegu, bo sztywny
// limit 900 znaków nie mieścił wiernego przepisania 7–8 sekcji, a komunikat
// odrzucenia w ogóle nie wspominał o długości.
describe("bodyRejection — kontrola przepisanej treści", () => {
  const original = "Rynki. Bitcoin: -6,2 procent, 91 500 USD. ".repeat(20).trim(); // ~840 znaków
  const sentence = "Bitcoin stracił 6,2 procent i kosztuje 91 500 dolarów. ";

  it("limit rośnie z oryginałem, ale nie spada poniżej 900", () => {
    expect(spokenLimit(300)).toBe(900);
    expect(spokenLimit(1000)).toBe(1600);
  });

  it("przyjmuje wierne przepisanie dłuższe niż 900 znaków, gdy oryginał jest długi", () => {
    const rewrite = sentence.repeat(22).trim(); // ~1200 znaków
    expect(rewrite.length).toBeGreaterThan(900);
    expect(bodyRejection(rewrite, original)).toBeNull();
  });

  it("odrzuca rozgadaną treść i podaje długości", () => {
    const why = bodyRejection(sentence.repeat(40), original);
    expect(why).toMatch(/^treść za długa \(\d+ > 1\d{3} znaków, oryginał \d+\)$/);
  });

  it("odrzuca treść krótszą niż połowa oryginału i mówi to wprost", () => {
    expect(bodyRejection(sentence.repeat(3), original)).toMatch(/krótsza niż połowa/);
  });

  it("odrzuca markdown osobnym powodem", () => {
    expect(bodyRejection(`- ${sentence.repeat(10)}`, original)).toBe(
      "treść w markdownie albo listą",
    );
  });

  it("odrzuca pustą i prawie pustą treść", () => {
    expect(bodyRejection(null, original)).toMatch(/za krótka/);
    expect(bodyRejection("Ok.", original)).toMatch(/za krótka/);
  });
});
