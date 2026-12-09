/**
 * Diagnoza botów /rynki z wiersza poleceń (workflow „Market diagnose”).
 *
 *   npx tsx scripts/market-diagnose.ts            # przelicz i zapisz dzisiejszą, wypisz markdown
 *   npx tsx scripts/market-diagnose.ts --latest   # tylko wypisz ostatnią zapisaną (bez przeliczania)
 *   npx tsx scripts/market-diagnose.ts --history  # lista zapisanych diagnoz + ustalenia każdej
 *   npx tsx scripts/market-diagnose.ts --json     # pełny raport JSON zamiast markdown
 *
 * Markdown trafia na stdout i do podsumowania joba (GITHUB_STEP_SUMMARY) —
 * tam czyta go Claude w kolejnych sesjach, bez dostępu do bazy.
 */
import { appendFileSync } from "node:fs";
import { startJob } from "../src/lib/jobs/jobRun";
import { recomputeDiagnosis } from "../src/lib/markets/diagnosis.server";
import type { DiagnosisReport } from "../src/lib/markets/diagnosis";

const args = new Set(process.argv.slice(2));

function emit(text: string) {
  console.log(text);
  const summary = process.env.GITHUB_STEP_SUMMARY;
  if (summary) appendFileSync(summary, `${text}\n`);
}

async function main(): Promise<void> {
  const job = startJob("market-diagnose");
  const { db, ownerId } = job;

  if (args.has("--history")) {
    const { data, error } = await db
      .from("market_diagnoses")
      .select("as_of, generated_at, trigger, report")
      .eq("owner_id", ownerId)
      .order("as_of", { ascending: false })
      .limit(60);
    if (error) throw new Error(error.message);
    const lines = ["# Historia diagnoz botów"];
    for (const row of data ?? []) {
      const r = row.report as unknown as DiagnosisReport;
      lines.push(`\n## ${row.as_of} (${row.trigger}, ${row.generated_at})`);
      for (const f of r.findings ?? []) lines.push(`- [${f.severity}] ${f.text}`);
    }
    emit(lines.join("\n"));
    return;
  }

  if (args.has("--latest")) {
    const { data, error } = await db
      .from("market_diagnoses")
      .select("summary_md, report")
      .eq("owner_id", ownerId)
      .order("as_of", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) {
      emit("Brak zapisanych diagnoz — uruchom bez --latest.");
      return;
    }
    emit(args.has("--json") ? JSON.stringify(data.report, null, 2) : data.summary_md);
    return;
  }

  const result = await recomputeDiagnosis(db, ownerId, "script");
  if (!result) {
    emit("Brak prognoz w grze — nie ma czego diagnozować.");
    return;
  }
  emit(args.has("--json") ? JSON.stringify(result.report, null, 2) : result.markdown);
}

main().catch((err) => {
  console.log(`::error::${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
