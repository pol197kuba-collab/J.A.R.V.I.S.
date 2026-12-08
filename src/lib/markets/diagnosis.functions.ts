// MARKET GRID — diagnoza botów dla UI (/rynki → „Diagnoza botów”).
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { logServerError } from "@/lib/system/logServerError";
import type { DiagnosisReport } from "./diagnosis";

export type DiagnosisListItem = {
  asOf: string;
  generatedAt: string;
  trigger: string;
  findings: number;
  high: number;
};

export type DiagnosisView = {
  /** Zapisane dni, od najnowszego (historia). */
  history: DiagnosisListItem[];
  /** Wybrany dzień (domyślnie najnowszy); null = jeszcze żadnej diagnozy. */
  current: {
    asOf: string;
    generatedAt: string;
    trigger: string;
    report: DiagnosisReport;
    markdown: string;
  } | null;
};

const DIAG_KEY = "market-diagnosis";
export const diagnosisQueryKey = (asOf: string | null) => [DIAG_KEY, asOf ?? "latest"] as const;
export const DIAGNOSIS_QUERY_ROOT = [DIAG_KEY] as const;

export const getDiagnosis = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        asOf: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .nullable()
          .optional(),
      })
      .parse(input ?? {}),
  )
  .handler(async ({ context, data }): Promise<DiagnosisView> => {
    const { supabase, userId } = context;
    const { data: rows, error } = await supabase
      .from("market_diagnoses")
      .select("as_of, generated_at, trigger, report")
      .eq("owner_id", userId)
      .order("as_of", { ascending: false })
      .limit(90);
    if (error) {
      await logServerError(supabase, userId, "markets.diagnosis.list", error);
      throw new Error(error.message);
    }
    const history: DiagnosisListItem[] = (rows ?? []).map((r) => {
      const findings = (r.report as unknown as DiagnosisReport).findings ?? [];
      return {
        asOf: r.as_of,
        generatedAt: r.generated_at,
        trigger: r.trigger,
        findings: findings.length,
        high: findings.filter((f) => f.severity === "high").length,
      };
    });
    const asOf = data.asOf ?? history[0]?.asOf ?? null;
    if (!asOf) return { history, current: null };
    const { data: row, error: rowErr } = await supabase
      .from("market_diagnoses")
      .select("as_of, generated_at, trigger, report, summary_md")
      .eq("owner_id", userId)
      .eq("as_of", asOf)
      .maybeSingle();
    if (rowErr) throw new Error(rowErr.message);
    return {
      history,
      current: row
        ? {
            asOf: row.as_of,
            generatedAt: row.generated_at,
            trigger: row.trigger,
            report: row.report as unknown as DiagnosisReport,
            markdown: row.summary_md,
          }
        : null,
    };
  });

/** Przelicza i zapisuje dzisiejszą diagnozę (przycisk „Przelicz”). */
export const recomputeDiagnosisNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { recomputeDiagnosis } = await import("./diagnosis.server");
    try {
      const result = await recomputeDiagnosis(supabase, userId, "manual");
      return { asOf: result?.report.asOf ?? null };
    } catch (err) {
      await logServerError(supabase, userId, "markets.diagnosis.recompute", err);
      throw err instanceof Error ? err : new Error(String(err));
    }
  });
