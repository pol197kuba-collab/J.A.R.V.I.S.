// Wspólne kroki testów w przeglądarce: logowanie i przejście do modułu.
import { expect, type Page } from "@playwright/test";
import { E2E_EMAIL, E2E_PASSWORD } from "./fixtures";

/** Klasyczne wejście (bez sceny 3D) i logowanie; kończy na ekranie /jarvis. */
export async function login(page: Page): Promise<void> {
  await page.goto("/?loginScene=0");
  await page.getByRole("button", { name: /Engage JARVIS/i }).click();
  await page.locator('input[type="email"]').fill(E2E_EMAIL);
  await page.locator('input[type="password"]').fill(E2E_PASSWORD);
  await page.getByRole("button", { name: /Request Access/i }).click();
  await page.getByPlaceholder("wpisz komendę dla J.A.R.V.I.S.…").waitFor({ timeout: 60_000 });
}

/** Przejście wewnątrz aplikacji paletą modułów Ctrl+K (przeładowanie wróciłoby do /jarvis). */
export async function openModule(page: Page, title: string, path: string): Promise<void> {
  // W trakcie animacji przejścia aplikacja celowo ignoruje wybór modułu, a adres
  // zmienia się jeszcze przed jej końcem. Menu boczne odblokowuje się razem z paletą.
  await expect(page.locator('[data-sidebar="menu-button"]').first()).toBeEnabled({
    timeout: 30_000,
  });
  await page.keyboard.press("Control+k");
  await page.getByPlaceholder("Przejdź do modułu…").fill(title);
  // Konkretna pozycja, nie pierwsza z listy — „Mózg” też pasuje do „notatki”
  // (słowa kluczowe) i bywa wyżej.
  await page.getByRole("option", { name: title, exact: true }).click();
  await expect(page).toHaveURL((url) => url.pathname === path, { timeout: 30_000 });
}
