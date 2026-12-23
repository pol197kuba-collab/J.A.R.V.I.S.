// Test dymny (plan naprawczy, etap 9, A26): logowanie → czat → odpowiedź →
// notatka widoczna w /notes. Regresje z etapu 5 (#230–#232) złapał
// właściciel, nie testy — ten test przechodzi tę samą drogę co człowiek.
import { expect, test } from "@playwright/test";
import { login, openModule } from "./app";
import { LIVE_NOTE_TITLE, LIVE_NOTE_WAIT_MS, MOCK_REPLY, NOTE_TITLE } from "./fixtures";
import { insertNoteOutsideApp, isToolEnabledFor } from "./localDb";

// Przy błędzie: adres i widoczny tekst do logu CI (zrzut ekranu jest
// w artefakcie, ale log czyta się szybciej).
test.afterEach(async ({ page }, testInfo) => {
  if (testInfo.status === testInfo.expectedStatus) return;
  const text = await page
    .locator("body")
    .innerText()
    .catch(() => "(brak tekstu)");
  console.log(`[e2e] adres: ${page.url()}`);
  console.log(`[e2e] widoczny tekst:\n${text.slice(0, 2000)}`);
});

test("logowanie → czat → odpowiedź → notatka w /notes", async ({ page }) => {
  // Logowanie: e2e/app.ts. Po sekwencji startowej aplikacja otwiera ekran domowy trybu HUD: /jarvis
  // z konsolą czatu (MODE_HOME).
  await login(page);
  const input = page.getByPlaceholder("wpisz komendę dla J.A.R.V.I.S.…");
  await input.fill("Zapisz notatkę: kupić mleko");
  await input.press("Enter");

  // Odpowiedź modelu (atrapy) po wykonaniu save_note na serwerze.
  await expect(page.getByText(MOCK_REPLY)).toBeVisible({ timeout: 60_000 });

  // Do notatek wewnątrz aplikacji (przeładowanie wróciłoby do /jarvis):
  // paleta modułów Ctrl+K.
  await openModule(page, "Notatki", "/notes");
  await expect(page.getByText(NOTE_TITLE)).toBeVisible({ timeout: 30_000 });

  // Etap 7: notatka zapisana poza aplikacją (job, inne urządzenie) pojawia się
  // bez przeładowania — przez realtime, nie przez zapasowe odpytywanie (60 s).
  await insertNoteOutsideApp(LIVE_NOTE_TITLE, "Wpisana wprost do bazy.");
  await expect(page.getByText(LIVE_NOTE_TITLE)).toBeVisible({ timeout: LIVE_NOTE_WAIT_MS });
});

test("Agent Hub → zakładka Narzędzia: macierz narzędzie × agent", async ({ page }) => {
  await login(page);
  await openModule(page, "Agent Hub", "/agent-hub");

  await page.getByRole("tab", { name: "Narzędzia" }).click();
  await expect(page.getByText(/NARZĘDZIA AGENTÓW/i)).toBeVisible({ timeout: 30_000 });
  // Katalog z migracji: kategoria notatek i nowe narzędzie dojazdu.
  await expect(page.getByRole("region", { name: "Notatki i pamięć" })).toBeVisible();
  await page.getByRole("searchbox", { name: "Szukaj narzędzia" }).fill("check_commute");
  const commute = page.getByRole("region", { name: "Rynki, paliwa i dojazd" });
  await expect(commute).toBeVisible();
  // Konto testowe powstaje po migracjach, więc ma narzędzie wyłączone —
  // włączamy je i sprawdzamy zapis w bazie.
  const chip = commute.getByRole("button", { name: "J.A.R.V.I.S.", exact: true });
  await expect(chip).toHaveAttribute("aria-pressed", "false");
  await chip.click();
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  await expect(chip).toBeEnabled({ timeout: 15_000 });
  await expect
    .poll(() => isToolEnabledFor("jarvis", "check_commute"), { timeout: 15_000 })
    .toBe(true);
});
