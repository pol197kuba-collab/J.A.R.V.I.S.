// Każdy moduł otwiera się na pustym koncie: jest jego treść, nie ma ekranu
// błędu ani nieobsłużonego wyjątku. Konto testowe nie ma danych, więc to
// sprawdza też puste stany. Logowanie, czat, notatki i Agent Hub: smoke.spec.ts.
import { expect, test } from "@playwright/test";
import { MODULE_ITEMS } from "../src/components/jarvis/modules";
import { login, openModule } from "./app";

/** Tytuł karty przeglądarki i tekst, po którym widać, że moduł się wyrenderował. */
const SCREENS: Record<string, { title: string; text?: RegExp }> = {
  "/": { title: "JARVIS // Command Center", text: /COMMAND \/\/ OVERVIEW/i },
  "/mozg": { title: "JARVIS // Mózg" },
  "/situation-room": { title: "JARVIS // Situation Room", text: /DOJAZD \/\/ BRAK/i },
  "/wydatki": { title: "JARVIS // Wydatki", text: /WYDATKI \/\/ MIESIĄC/i },
  "/paliwa": { title: "JARVIS // Paliwa", text: /ORLEN \/\/ CENNIK HURTOWY/i },
  "/rynki": { title: "JARVIS // Rynki", text: /MARKET GRID \/\/ PULS/i },
  "/vision": { title: "JARVIS // Vision" },
  "/tasks": { title: "JARVIS // Tasks", text: /OPS \/\/ TASK CONTROL/i },
  "/notes": { title: "JARVIS // Notes", text: /ARCHIVE \/\/ NOTES/i },
  "/documents": { title: "JARVIS // Documents", text: /ARCHIVE \/\/ INDEX/i },
  "/agent-hub": { title: "JARVIS // Agent Hub", text: /SUBSYSTEM \/\/ AGENT HUB/i },
  "/system-logs": { title: "JARVIS // System Logs", text: /LOG STREAM \/\/ CORE/i },
  "/settings": { title: "JARVIS // Settings", text: /CONFIGURATION \/\/ CORE/i },
  // Na końcu: wejście do miasta przełącza całą aplikację w tryb Town.
  "/town": { title: "JARVIS // Agent Town", text: /AGENT TOWN \/\/ PIĘTRO AGENTÓW/i },
};

test("lista ekranów zgadza się z menu", () => {
  // /jarvis to ekran startowy, sprawdza go samo logowanie.
  const menu = MODULE_ITEMS.map((m) => m.url).filter((url) => url !== "/jarvis");
  expect(Object.keys(SCREENS).sort()).toEqual([...menu].sort());
});

test("każdy moduł otwiera się bez błędu", async ({ page }) => {
  const crashes: string[] = [];
  page.on("pageerror", (err) => crashes.push(`${new URL(page.url()).pathname}: ${err.message}`));
  await login(page);

  for (const [path, screen] of Object.entries(SCREENS)) {
    await test.step(path, async () => {
      const entry = MODULE_ITEMS.find((m) => m.url === path)!;
      await openModule(page, entry.title, path);
      await expect(page).toHaveTitle(screen.title, { timeout: 30_000 });
      if (screen.text) {
        await expect(page.getByText(screen.text).first()).toBeVisible({ timeout: 30_000 });
      }
      await expect(page.getByText("This page didn't load")).toHaveCount(0);
    });
  }
  expect(crashes).toEqual([]);
});
