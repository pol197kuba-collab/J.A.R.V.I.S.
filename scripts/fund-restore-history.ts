/**
 * Jednorazowe przywrócenie historii funduszu (workflow „Market diagnose”,
 * tryb restore-fund-history). Po wdrożeniu 18.12 nowe reguły ryzyka
 * przeliczyły całą grę wstecz — to był błąd. Teraz reguły mają ery
 * (engine.ts: RULE_ERAS), więc symulacja odtwarza przeszłość na regułach,
 * które wtedy obowiązywały; ten skrypt zapisuje ją raz z rewritePast, bo
 * zwykły zapis zamrożonych dni już nie nadpisuje.
 *
 * Zwykłe przeliczenia NIGDY nie używają rewritePast. Wypisuje same agregaty
 * (repo jest publiczne).
 */
import { appendFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/integrations/supabase/types";
import { jobConfig } from "../src/lib/jobs/jobRun";
import { DEFAULT_RULES } from "../src/lib/fund/engine";
import { computeFund, persistFund } from "../src/lib/fund/fund.server";

function emit(text: string) {
  console.log(text);
  const summary = process.env.GITHUB_STEP_SUMMARY;
  if (summary) appendFileSync(summary, `${text}\n`);
}

const pct = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`;

async function main() {
  const cfg = jobConfig();
  const db = createClient<Database>(cfg.url, cfg.serviceRoleKey, {
    auth: { persistSession: false },
  });
  const today = new Date().toISOString().slice(0, 10);
  const run = await computeFund(db, cfg.ownerId, today);
  if (!run) {
    emit("Brak danych funduszu — nic nie zapisano.");
    return;
  }
  emit(`# Przywrócenie historii funduszu (od ${run.start} do ${run.end})\n`);
  emit("| gracz | wynik dziś | wycena 18.12 |");
  emit("|---|---|---|");
  for (const p of run.players) {
    const d18 = p.result.nav.find((n) => n.date === "2026-12-18");
    const start = DEFAULT_RULES.startCashPln;
    emit(
      `| ${p.label} | ${pct(p.metrics.returnPct)} | ${d18 ? pct((d18.navPln / start - 1) * 100) : "—"} |`,
    );
  }
  const summary = await persistFund(db, cfg.ownerId, run, { today, rewritePast: true });
  emit(`\nZapisano ${summary.players.length} graczy (historia nadpisana jednorazowo).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
