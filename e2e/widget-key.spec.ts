// Klucz widgetów: utworzony w Ustawieniach otwiera dane widgetu bez logowania,
// a zły, wymieniony i usunięty klucz nie otwierają niczego.
import { expect, test } from "@playwright/test";
import { login, openModule } from "./app";
import { localDb, saveCommuteFeedAsJob } from "./localDb";

const anon = () => ({
  apikey: process.env.JARVIS_SUPABASE_PUBLISHABLE_KEY!,
  "Content-Type": "application/json",
});

async function readFeed(key: string, name = "commute"): Promise<unknown> {
  const res = await fetch(`${localDb().url}/rest/v1/rpc/widget_feed`, {
    method: "POST",
    headers: anon(),
    body: JSON.stringify({ p_key: key, p_name: name }),
  });
  expect(res.status).toBe(200);
  return res.json();
}

test("klucz widgetów: utworzenie, odczyt, wymiana i usunięcie", async ({ page }) => {
  const data = { legs: [{ dir: "to", min: 31 }] };
  await saveCommuteFeedAsJob(data);

  await login(page);
  await openModule(page, "Settings", "/settings");
  await page.getByRole("tab", { name: "Powiadomienia" }).click();

  const instruction = page.getByLabel("Instrukcja: Dojazd");
  const keyFromPage = async () => (await instruction.inputValue()).match(/jwk_[0-9a-f]{64}/)![0];

  await page.getByRole("button", { name: "Utwórz klucz" }).click();
  await expect(instruction).toBeVisible({ timeout: 30_000 });
  const first = await keyFromPage();
  expect(await readFeed(first)).toEqual({ at: expect.any(String), data });
  expect(await readFeed(first, "fund")).toBeNull();
  expect(await readFeed("jwk_zly")).toBeNull();

  // Bez klucza tabel nie da się przeczytać.
  for (const table of ["widget_feeds", "widget_keys"]) {
    const res = await fetch(`${localDb().url}/rest/v1/${table}?select=*`, { headers: anon() });
    expect(res.ok, table).toBe(false);
  }

  await page.getByRole("button", { name: "Wymień klucz" }).click();
  await expect.poll(keyFromPage, { timeout: 30_000 }).not.toBe(first);
  const second = await keyFromPage();
  expect(await readFeed(first)).toBeNull();
  expect(await readFeed(second)).toEqual({ at: expect.any(String), data });

  await page.getByRole("button", { name: "Usuń klucz" }).click();
  await expect(page.getByRole("button", { name: "Utwórz klucz" })).toBeVisible({ timeout: 30_000 });
  expect(await readFeed(second)).toBeNull();
});
