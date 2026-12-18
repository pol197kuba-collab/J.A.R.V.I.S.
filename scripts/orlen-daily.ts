/**
 * Nocny zaciąg modułu paliwowego — uruchamiany przez
 * .github/workflows/orlen-prices.yml (i ręcznie: `npx tsx
 * scripts/orlen-daily.ts --dry-run`).
 *
 * Skrypt jest CIENKI z rozmysłem: cała logika siedzi w src/lib/fuel/*,
 * pokryta testami vitest i używana też przez server functions. Tutaj są
 * wyłącznie: odczyt sekretów, kolejność kroków, izolacja błędów i raport.
 *
 * Każdy krok jest w osobnym try/catch — awaria newsów nie może zablokować
 * zapisu cen, bo to ceny są powodem, dla którego ten job istnieje. Ale
 * każda awaria kończy się niezerowym kodem wyjścia, żeby zakładka Actions
 * świeciła na czerwono zamiast cicho przepuszczać zepsuty przebieg.
 */
import { createClient } from "@supabase/supabase-js";
import type { Database, Json } from "../src/integrations/supabase/types";
import { ORLEN_PRODUCTS } from "../src/lib/fuel/orlen";
import {
  ingestMarket,
  ingestNews,
  ingestPrices,
  isTransientSourceError,
  type Db,
} from "../src/lib/fuel/ingest.server";
import { evaluateStandingOrders } from "../src/lib/orders/evaluate.server";
import { describeKeys, jobModelKeys } from "../src/lib/jobs/modelKeys.server";
import { startJob } from "../src/lib/jobs/jobRun";

const args = new Set(process.argv.slice(2));
const DRY_RUN = args.has("--dry-run");
const FULL = args.has("--backfill") || process.env.ORLEN_BACKFILL === "true";

function notice(message: string) {
  console.log(`::notice::${message}`);
}
function warn(message: string) {
  console.log(`::warning::${message}`);
}
function fail(message: string) {
  console.log(`::error::${message}`);
}

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    fail(`Brak wymaganego sekretu ${name}. Ustaw go w Settings → Secrets → Actions.`);
    process.exit(1);
  }
  return value;
}

async function main(): Promise<void> {
  if (DRY_RUN) {
    // Tryb podglądu: odpytujemy źródła, ale niczego nie zapisujemy — służy
    // do sprawdzenia, czy API Orlenu, Yahoo i NBP nadal odpowiadają tym,
    // czego oczekują parsery, bez dotykania produkcyjnej bazy.
    const { fetchProductPrices } = await import("../src/lib/fuel/ingest.server");
    const today = new Date().toISOString().slice(0, 10);
    const from = new Date(Date.now() - 14 * 86_400_000).toISOString().slice(0, 10);

    for (const product of ORLEN_PRODUCTS) {
      try {
        const { points, rejected } = await fetchProductPrices(product, from, today);
        const last = points[points.length - 1];
        console.log(
          `[dry-run] ${product.code.padEnd(10)} ${points.length} punktów, ${rejected} odrzuconych` +
            (last ? `, ostatni: ${last.date} = ${last.price} PLN/m³` : ""),
        );
      } catch (err) {
        fail(`[dry-run] ${product.code}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    notice("Tryb dry-run — nic nie zostało zapisane do bazy.");
    return;
  }

  // Jedna droga uwierzytelnienia: service role + JARVIS_OWNER_ID (etap 6b,
  // src/lib/jobs/jobRun.ts). Logowanie hasłem ukryło awarię kluczy po etapie 5.
  const job = startJob("orlen-prices");
  const { db, ownerId } = job;

  // Klucz Gemini z Ustawień → Klucze API; sekret GitHuba tylko jako zapas.
  const keys = await jobModelKeys(ownerId);
  notice(describeKeys(keys));
  const geminiKey = keys.geminiApiKey;
  if (!geminiKey) {
    warn("Brak klucza Gemini — newsy dostaną ocenę heurystyczną zamiast streszczeń po polsku.");
  }

  const failures: string[] = [];

  /** Zapisuje awarię tak, żeby była widoczna i w Actions, i w /system-logs. */
  async function report(step: string, message: string, meta: Json = {}) {
    failures.push(`${step}: ${message}`);
    fail(`${step}: ${message}`);
    try {
      await db.from("system_events").insert({
        owner_id: ownerId,
        level: "error",
        source: "orlen-fuel",
        message: `[cron] ${step}: ${message}`,
        meta,
      });
    } catch {
      // Jeśli nawet log nie przechodzi, zostaje ::error:: powyżej.
    }
  }

  // ---------- 1. Ceny ----------
  try {
    const summaries = await ingestPrices(db, { full: FULL });
    for (const s of summaries) {
      if (s.error && isTransientSourceError(s.error)) {
        // Awaria po stronie Orlenu (503, sieć) po wszystkich próbach: dane
        // dociągnie następny przebieg (okno 7 dni) — ostrzeżenie, nie czerwony job.
        warn(`ceny: ${s.product} — ${s.error} (przejściowe, uzupełni następny przebieg)`);
        try {
          await db.from("system_events").insert({
            owner_id: ownerId,
            level: "warn",
            source: "orlen-fuel",
            message: `[cron] ceny: ${s.product} — ${s.error} (przejściowe)`,
            meta: {} as Json,
          });
        } catch {
          // ::warning:: powyżej wystarczy
        }
      } else if (s.error)
        await report("ceny", `${s.product} — ${s.error}`, { summaries } as unknown as Json);
      else
        notice(
          `ceny ${s.product}: pobrano ${s.fetched}, zapisano ${s.written}, odrzucono ${s.rejected}`,
        );
    }
  } catch (err) {
    await report("ceny", err instanceof Error ? err.message : String(err));
  }

  // ---------- 2. Rynek ----------
  try {
    const market = await ingestMarket(db, { days: FULL ? 730 : 90 });
    if (market.error) await report("rynek", market.error);
    else notice(`rynek: Brent ${market.brent} punktów, USD/PLN ${market.usdPln} punktów`);
  } catch (err) {
    await report("rynek", err instanceof Error ? err.message : String(err));
  }

  // ---------- 3. Newsy ----------
  try {
    const news = await ingestNews(db, geminiKey, ownerId);
    if (news.error) await report("newsy", news.error);
    else
      notice(
        `newsy: ${news.fetched} pobranych, ${news.fresh} nowych (ocena: ${news.classifiedBy})`,
      );
  } catch (err) {
    await report("newsy", err instanceof Error ? err.message : String(err));
  }

  // ---------- 4. Stałe rozkazy ----------
  // Progi paliwowe nie są już liczone tutaj: od migracji 20260922100000
  // mieszkają w `standing_orders` razem z rozkazami rynkowymi i ocenia je
  // jeden wspólny ewaluator. Dzięki temu „powiadom mnie, gdy ON spadnie
  // poniżej 5200" i „powiadom mnie, gdy Bitcoin tąpnie o 5%" to ten sam
  // mechanizm, a nie dwa podobne.
  try {
    const orders = await evaluateStandingOrders(db, "fuel");
    for (const message of orders.errors) await report("rozkazy", message);
    notice(
      `rozkazy: ${orders.triggered} z ${orders.checked} wyzwolonych` +
        (orders.skipped > 0 ? `, ${orders.skipped} bez danych` : ""),
    );
  } catch (err) {
    await report("rozkazy", err instanceof Error ? err.message : String(err));
  }

  if (failures.length > 0) {
    fail(`Przebieg zakończony z ${failures.length} błędami.`);
    process.exit(1);
  }
  notice("Przebieg zakończony bez błędów.");
}

main().catch((err: unknown) => {
  fail(`Nieobsłużony błąd: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
  process.exit(1);
});
