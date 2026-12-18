// MARKET GRID — diagnoza botów: wczytanie danych, przeliczenie, zapis.
//
// Liczona na tej samej symulacji co ranking funduszu (fund.server:
// loadFundData + runFund), plus pełne prognozy (wnioski, migawki wejścia),
// notowania i nagłówki newsów. Wynik ląduje w market_diagnoses: jeden
// wiersz na dzień, starsze dni zostają (historia diagnoz). Bez modelu AI,
// zero tokenów.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import { fetchAllPages } from "@/lib/db/paginate";
import { addDays } from "@/lib/fund/engine";
import { loadFundData, runFund } from "@/lib/fund/fund.server";
import { rulesForPlayer } from "@/lib/fund/settings";
import { PLAYERS } from "@/lib/fund/players";
import {
  buildDiagnosis,
  diagnosisMarkdown,
  DIAGNOSIS_VERSION,
  fullRules,
  type DiagNews,
  type DiagPrediction,
  type DiagnosisReport,
} from "./diagnosis";
import { LESSON_WINDOW_DAYS } from "./lessons";
import { shadowOf } from "./breaker";

type Db = SupabaseClient<Database>;

export type DiagnosisTrigger = "job" | "manual" | "script";

/** Przelicza diagnozę na dziś (bez zapisu). null = brak prognoz w grze. */
export async function computeDiagnosis(
  db: Db,
  ownerId: string,
  today = new Date().toISOString().slice(0, 10),
): Promise<{ report: DiagnosisReport; markdown: string } | null> {
  const data = await loadFundData(db, ownerId, today);
  if (!data) return null;
  const run = runFund(data, today);
  if (!run) return null;

  // Prognozy z pełnym kontekstem: od startu gry, ale co najmniej okno
  // wniosków wstecz (pula, z której liczone są wnioski).
  const lessonsFrom = addDays(today, -LESSON_WINDOW_DAYS);
  const from = run.start < lessonsFrom ? run.start : lessonsFrom;
  const rows = await fetchAllPages<{
    id: string;
    symbol: string;
    source: string;
    horizon_days: number;
    made_on: string | null;
    direction: string;
    confidence: number;
    rationale_pl: string | null;
    regime: string | null;
    outcome: string | null;
    actual_change_pct: number | null;
    stale: boolean;
    lessons: Json | null;
    lessons_meta: Json | null;
    lessons_off: Json | null;
    features: Json | null;
    model: string | null;
  }>((f, t) =>
    db
      .from("market_predictions")
      .select(
        "id, symbol, source, horizon_days, made_on, direction, confidence, rationale_pl, regime, outcome, actual_change_pct, stale, lessons, lessons_meta, lessons_off, features, model",
      )
      .eq("owner_id", ownerId)
      .gte("made_on", from)
      .order("made_at", { ascending: true })
      .order("id", { ascending: true })
      .range(f, t),
  );
  // Próba wniosków na sucho: wiersz „z wnioskami” trzyma werdykt AI (nim
  // grał fundusz), a werdykt z wnioskami jest w lessons_off.shadow — test
  // A/B i kalibracja oceniają ten drugi.
  const predictions: DiagPrediction[] = rows.flatMap((r) => {
    const shadow = r.source === "ai_learned" ? shadowOf(r.lessons_off) : null;
    return r.made_on === null
      ? []
      : [
          {
            id: r.id,
            symbol: r.symbol,
            source: r.source,
            horizonDays: r.horizon_days,
            madeOn: r.made_on,
            direction: shadow?.direction ?? r.direction,
            confidence: shadow?.confidence ?? r.confidence,
            rationale: r.rationale_pl,
            regime: r.regime,
            outcome: r.outcome,
            actualChangePct: r.actual_change_pct === null ? null : Number(r.actual_change_pct),
            stale: r.stale,
            lessons: r.lessons,
            lessonsMeta: r.lessons_meta,
            lessonsOff: r.lessons_off,
            features: r.features,
            model: r.model,
          },
        ];
  });

  // Nagłówki do gwałtownych ruchów — z cache'u newsów (jeśli jeszcze je ma).
  const newsRows = await fetchAllPages<{
    title: string;
    published_at: string | null;
    symbols: string[] | null;
    impact: string | null;
    impact_score: number | null;
  }>((f, t) =>
    db
      .from("market_news_items")
      .select("title, published_at, symbols, impact, impact_score, id")
      .gte("published_at", `${addDays(run.start, -3)}T00:00:00Z`)
      .order("published_at", { ascending: true })
      .order("id", { ascending: true })
      .range(f, t),
  );
  const news: DiagNews[] = newsRows
    .filter((n) => (n.symbols?.length ?? 0) > 0)
    .map((n) => ({
      title: n.title,
      publishedAt: n.published_at,
      symbols: n.symbols ?? [],
      impact: n.impact,
      impactScore: n.impact_score,
    }));

  const playerKind = new Map(PLAYERS.map((p) => [p.key, p.kind]));
  const report = buildDiagnosis({
    asOf: today,
    run,
    closes: data.closes,
    predictions,
    news,
    rulesFor: (key) =>
      fullRules(
        rulesForPlayer(data.settings, {
          key,
          kind: playerKind.get(key) ?? "source",
        }),
      ),
  });
  return { report, markdown: diagnosisMarkdown(report) };
}

/** Przelicza i zapisuje diagnozę dnia (kolejne przeliczenie tego dnia nadpisuje). */
export async function recomputeDiagnosis(
  db: Db,
  ownerId: string,
  trigger: DiagnosisTrigger,
  today = new Date().toISOString().slice(0, 10),
): Promise<{ report: DiagnosisReport; markdown: string } | null> {
  const result = await computeDiagnosis(db, ownerId, today);
  if (!result) return null;
  const { error } = await db.from("market_diagnoses").upsert(
    {
      owner_id: ownerId,
      as_of: today,
      generated_at: new Date().toISOString(),
      version: DIAGNOSIS_VERSION,
      trigger,
      report: result.report as unknown as Json,
      summary_md: result.markdown,
    },
    { onConflict: "owner_id,as_of" },
  );
  if (error) throw new Error(`market_diagnoses: ${error.message}`);
  return result;
}
