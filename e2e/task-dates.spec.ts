// Termin zadania: ustawiony w formularzu, widoczny na liście, zmieniony i
// usunięty w edycji.
import { expect, test } from "@playwright/test";
import { login, openModule } from "./app";

test("termin zadania: dodanie, zmiana i usunięcie", async ({ page }) => {
  const title = `Test terminu ${Date.now()}`;
  const shown = (day: string) =>
    page.evaluate((d) => new Date(`${d}T12:00:00`).toLocaleDateString(), day);

  await login(page);
  await openModule(page, "Zadania", "/tasks");
  await page.getByRole("button", { name: "new task" }).click();
  await page.getByPlaceholder("New task title…").fill(title);
  await page.getByLabel("Termin").fill("2031-05-20");
  await page.getByRole("button", { name: "Add", exact: true }).click();

  const row = page.locator("div.group").filter({ hasText: title });
  await expect(row.getByText(await shown("2031-05-20"))).toBeVisible({ timeout: 30_000 });

  await row.hover();
  await row.getByRole("button", { name: "Edit task" }).click();
  await expect(page.getByLabel("Termin")).toHaveValue("2031-05-20");
  await page.getByLabel("Termin").fill("2031-06-01");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(row.getByText(await shown("2031-06-01"))).toBeVisible({ timeout: 30_000 });

  await row.hover();
  await row.getByRole("button", { name: "Edit task" }).click();
  await page.getByLabel("Termin").fill("");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(row.getByText(await shown("2031-06-01"))).toHaveCount(0, { timeout: 30_000 });
});
