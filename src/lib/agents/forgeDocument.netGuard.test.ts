import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("node:dns/promises", () => ({ lookup: vi.fn() }));

import { lookup } from "node:dns/promises";
import { fetchWebSearchOgImage } from "./forgeDocument.server";

// Adres zdjęcia podaje cudza strona, więc musi przejść tę samą ochronę co
// fetch_url: bez sieci wewnętrznej, także po przekierowaniu i przez DNS.

const PAGE = "https://strona.example/zamek";
const lookupMock = vi.mocked(lookup);

const page = (imageUrl: string) =>
  new Response(
    `<html><head><title>Malbork Castle</title><meta property="og:image" content="${imageUrl}"></head></html>`,
    { headers: { "content-type": "text/html" } },
  );
const image = () =>
  new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/jpeg" } });

/** Wyszukiwarka zwraca jedną stronę; resztę adresów obsługuje `routes`. */
function stubFetch(routes: Record<string, () => Response>) {
  const mock = vi.fn(async (input: unknown) => {
    const url = String(input);
    if (url.includes("generativelanguage")) {
      return Response.json({
        candidates: [{ groundingMetadata: { groundingChunks: [{ web: { uri: PAGE } }] } }],
      });
    }
    const route = routes[url];
    return route ? route() : new Response("", { status: 404 });
  });
  vi.stubGlobal("fetch", mock);
  return () => mock.mock.calls.map((c) => String(c[0]));
}

const search = () => fetchWebSearchOgImage("Malbork Castle", "klucz", () => {});

beforeEach(() => {
  lookupMock.mockReset();
  lookupMock.mockImplementation((async (host: string) => [
    { address: host === "wewnatrz.example" ? "10.0.0.5" : "93.184.216.34", family: 4 },
  ]) as never);
});
afterEach(() => vi.unstubAllGlobals());

describe("zdjęcia F.O.R.G.E. — ochrona przed adresami wewnętrznymi", () => {
  it("pobiera zdjęcie z publicznego adresu", async () => {
    stubFetch({
      [PAGE]: () => page("https://cdn.example/a.jpg"),
      "https://cdn.example/a.jpg": image,
    });
    expect((await search())?.mime).toBe("image/jpeg");
  });

  it.each([
    ["adres IP metadanych chmury", "http://169.254.169.254/latest"],
    ["domena wskazująca na sieć wewnętrzną", "https://wewnatrz.example/a.jpg"],
  ])("nie pobiera: %s", async (_name, target) => {
    const called = stubFetch({ [PAGE]: () => page(target), [target]: image });
    expect(await search()).toBeNull();
    expect(called()).not.toContain(target);
  });

  it("nie idzie za przekierowaniem do sieci wewnętrznej", async () => {
    const target = "http://127.0.0.1/tajne";
    const called = stubFetch({
      [PAGE]: () => page("https://cdn.example/a.jpg"),
      "https://cdn.example/a.jpg": () =>
        new Response(null, { status: 302, headers: { location: target } }),
      [target]: image,
    });
    expect(await search()).toBeNull();
    expect(called()).not.toContain(target);
  });
});
