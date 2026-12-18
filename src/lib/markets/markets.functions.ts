// MARKET GRID — server functions modułu /rynki.
//
// Plik jest CIENKI z rozmysłem: cała praca (zaciąg notowań, newsy, typer,
// rozliczanie prognoz) siedzi w ./ingest.server.ts, bo dokładnie to samo
// musi dać się wykonać z nocnego joba (scripts/markets-daily.ts), kiedy nikt
// nie otworzy strony. Tutaj zostaje to, co specyficzne dla żądania HTTP:
// uwierzytelnienie, walidacja wejścia, progi świeżości i kształt odpowiedzi.
//
// Ten sam podział co w module paliwowym (fuel.functions.ts + ingest.server.ts).
import type { LessonProgress } from "./lessons";
import type { BrainPrediction, Divergence, LessonSpan } from "./brain";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { assetBySymbol, MARKET_ASSETS, type MarketAsset } from "./assets";
import { fetchAllPages } from "@/lib/db/paginate";
import {
  catalogQuotes,
  computeSeriesStats,
  rangeStart,
  type CatalogQuoteRow,
  normalizeSeries,
  sessionsPerWeekFor,
  type PricePoint,
  type SeriesStats,
} from "./series";
import {
  aggregateSentiment,
  feedHealth,
  type FeedHealth,
  type MarketImpact,
  type MarketNewsItem,
  type SymbolSentiment,
} from "./news";
import type { SignalDirection } from "./signals";
import {
  buildScoreboard,
  toPredictionSource,
  type PredictionDirection,
  type PredictionSource,
  type Scoreboard,
} from "./scoreboard";
// Tylko typ — import jest wymazywany, więc ten plik nie wciąga
// ingest.server.ts (ani kluczy API) do bundla klienta.
import type { Db, ModelKeys, OutlookRow } from "./ingest.server";
import { readOwnerSecrets } from "@/lib/secrets/ownerSecrets.server";

export type { OutlookRow };

// Progi świeżości pilnują, żeby wejście na stronę nie oznaczało zaciągu.
// Sam zaciąg zna swoje progi per instrument (ingest.server.ts) — te tutaj
// dotyczą tego, jak często WOLNO go w ogóle zawołać z przeglądarki.
const MIN_NEWS_REFRESH_MS = 15 * 60_000;
const MIN_OUTLOOK_REFRESH_MS = 60 * 60_000;

let refreshInFlight: Promise<void> | null = null;
let lastNewsIngestAt = 0;
let newsInFlight: Promise<string[]> | null = null;
let lastOutlookAt = 0;
let outlookCache: MarketOutlook | null = null;

export type MarketSeries = {
  symbol: string;
  label: string;
  assetClass: MarketAsset["assetClass"];
  currency: string;
  colorToken: string;
  hint?: string;
  points: PricePoint[];
  stats: SeriesStats;
  /** Który dostawca oddał najświeższy punkt tej serii. */
  source: string | null;
  /** Na watchliście (false: tylko oglądany z listy obok wykresu). */
  watched?: boolean;
};

export type MarketGrid = {
  series: MarketSeries[];
  /** Symbole, których nie udało się pobrać ANI z cache'u, ani z API. */
  missing: Array<{ symbol: string; label: string; reason: string }>;
  refreshedAt: string;
  /** true, gdy to wywołanie faktycznie odpytało zewnętrzne API. */
  didFetch: boolean;
};

/** Klucze modeli tego użytkownika — BYOK, nigdy nie opuszczają serwera. */
async function loadModelKeys(supabase: Db, userId: string): Promise<ModelKeys> {
  const { data } = await readOwnerSecrets(userId, "gemini_api_key, anthropic_api_key");
  return {
    anthropicApiKey: data?.anthropic_api_key?.trim() || null,
    geminiApiKey: data?.gemini_api_key?.trim() || null,
  };
}

// --------------------------------------------------------- watchlista ----

export const getWatchlist = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { loadWatchlist } = await import("./ingest.server");
    return { symbols: await loadWatchlist(context.supabase, context.userId) };
  });

const SymbolInput = z.object({ symbol: z.string().min(1).max(32) });

export const addToWatchlist = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => SymbolInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const asset = assetBySymbol(data.symbol);
    if (!asset) throw new Error(`Nieznany instrument: ${data.symbol}`);

    // Nowa pozycja ląduje na końcu listy — czytamy tylko maksimum, bez
    // przepisywania pozostałych wierszy.
    const { data: tail } = await supabase
      .from("market_watchlist")
      .select("position")
      .eq("owner_id", userId)
      .order("position", { ascending: false })
      .limit(1)
      .maybeSingle();

    const { error } = await supabase
      .from("market_watchlist")
      .upsert(
        { owner_id: userId, symbol: asset.symbol, position: (tail?.position ?? -1) + 1 },
        { onConflict: "owner_id,symbol" },
      );
    if (error) throw new Error(error.message);
    return { ok: true as const, symbol: asset.symbol };
  });

export const removeFromWatchlist = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => SymbolInput.parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("market_watchlist")
      .delete()
      .eq("owner_id", context.userId)
      .eq("symbol", data.symbol.trim().toUpperCase());
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

// ---------------------------------------------------------- notowania ----

const GridInput = z
  .object({
    days: z.number().int().min(7).max(1000).optional().default(120),
    /** Wymusza zaciąg z API, pomijając próg świeżości (przycisk „odśwież"). */
    force: z.boolean().optional().default(false),
    /**
     * true = dociągnij nieświeże notowania z API przed odpowiedzią (strona
     * woła to w tle). false = od razu to, co jest w bazie; z API tylko
     * instrumenty bez żadnych notowań (świeżo dodane, podgląd z listy).
     */
    refresh: z.boolean().optional().default(false),
    /**
     * Instrumenty z katalogu oglądane spoza watchlisty (lista obok wykresu):
     * ich notowania przychodzą razem z obserwowanymi, bez dodawania do listy.
     */
    extra: z.array(z.string().min(1).max(32)).max(3).optional(),
  })
  .optional();

export const getMarketGrid = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => GridInput.parse(input))
  .handler(async ({ data, context }): Promise<MarketGrid> => {
    const days = data?.days ?? 120;
    const force = data?.force ?? false;
    const { supabase, userId } = context;

    const { ingestQuotes, loadWatchlist } = await import("./ingest.server");
    const watchlist = await loadWatchlist(supabase, userId);
    const watchedSet = new Set(watchlist);
    const extra = (data?.extra ?? []).filter((s) => !watchedSet.has(s) && assetBySymbol(s));
    const symbols = [...watchlist, ...extra];
    const assets = symbols.map(assetBySymbol).filter((a): a is MarketAsset => Boolean(a));

    const refresh = (data?.refresh ?? false) || force;
    const errors = new Map<string, string>();
    let didFetch = false;
    const ingest = async (list: MarketAsset[], forced: boolean) => {
      // Jedno odświeżenie naraz na proces — równolegli czytelnicy czekają na
      // ten sam zaciąg zamiast mnożyć żądania do darmowych API.
      if (refreshInFlight) {
        await refreshInFlight.catch(() => undefined);
        // Trwający zaciąg obejmował watchlistę, nie podgląd z listy obok
        // wykresu — ten dociągamy osobno.
        const extraAssets = list.filter((a) => !watchedSet.has(a.symbol));
        if (extraAssets.length > 0) {
          const r = await ingestQuotes(supabase, userId, extraAssets, days, forced);
          didFetch ||= r.didFetch;
          for (const [k, v] of r.errors) errors.set(k, v);
        }
        return;
      }
      const run = ingestQuotes(supabase, userId, list, days, forced).then((r) => {
        didFetch ||= r.didFetch;
        for (const [k, v] of r.errors) errors.set(k, v);
      });
      refreshInFlight = run.then(
        () => undefined,
        () => undefined,
      );
      try {
        await run;
      } finally {
        refreshInFlight = null;
      }
    };
    if (refresh) await ingest(assets, force);

    const since = new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
    // STRONICOWANE z tego samego powodu co w buildOutlook: dwadzieścia
    // instrumentów razy 120 dni przekracza limit 1000 wierszy, który
    // Supabase egzekwuje bez zgłaszania błędu. Bez tego wykresy pokazywały
    // najstarszy wycinek historii i wyglądały, jakby dane urwały się kilka
    // tygodni temu — ta sama awaria, którą przerobił moduł paliwowy.
    const readRows = () =>
      fetchAllPages<{
        symbol: string;
        quote_date: string;
        close: number;
        source: string;
      }>((from, to) =>
        supabase
          .from("market_quotes")
          .select("symbol, quote_date, close, source")
          .in("symbol", symbols)
          .gte("quote_date", since)
          .order("quote_date", { ascending: true })
          .order("symbol", { ascending: true })
          .range(from, to),
      );
    let rows = await readRows();
    if (!refresh) {
      // Szybka ścieżka: instrument bez ani jednego notowania (świeżo dodany,
      // podgląd spoza watchlisty) trzeba dociągnąć od razu — reszta czeka na
      // odświeżenie w tle.
      const have = new Set(rows.map((r) => r.symbol));
      const empty = assets.filter((a) => !have.has(a.symbol));
      if (empty.length > 0) {
        await ingest(empty, false);
        rows = await readRows();
      }
    }

    const bySymbol = new Map<string, Array<{ date: string; close: number; source: string }>>();
    for (const row of rows ?? []) {
      const bucket = bySymbol.get(row.symbol) ?? [];
      bucket.push({ date: row.quote_date, close: Number(row.close), source: row.source });
      bySymbol.set(row.symbol, bucket);
    }

    const series: MarketSeries[] = [];
    const missing: MarketGrid["missing"] = [];

    for (const asset of assets) {
      const bucket = bySymbol.get(asset.symbol) ?? [];
      const points = normalizeSeries(bucket);
      if (points.length === 0) {
        missing.push({
          symbol: asset.symbol,
          label: asset.label,
          reason: errors.get(asset.symbol) ?? "brak danych w cache i brak odpowiedzi z API",
        });
        continue;
      }
      series.push({
        symbol: asset.symbol,
        label: asset.label,
        assetClass: asset.assetClass,
        currency: asset.currency,
        colorToken: asset.colorToken,
        hint: asset.hint,
        points,
        stats: computeSeriesStats(points, sessionsPerWeekFor(asset.assetClass)),
        source: bucket[bucket.length - 1]?.source ?? null,
        watched: watchedSet.has(asset.symbol),
      });
    }

    return { series, missing, refreshedAt: new Date().toISOString(), didFetch };
  });

// -------------------------------------------------------------- newsy ----

export type MarketNews = {
  items: MarketNewsItem[];
  /** Wypadkowy wydźwięk newsów per instrument — NIE jest to prognoza ceny. */
  sentiment: SymbolSentiment[];
  /** Ile pozycji oceniło AI (reszta: heurystyka słownikowa). */
  aiCount: number;
  /** Czemu zaciąg nic nie przyniósł — puste, gdy wszystko poszło dobrze. */
  errors: string[];
  refreshedAt: string;
  /** Stan każdego kanału RSS z ostatnich 7 dni (panel „Źródła newsów”). */
  feeds: FeedHealth[];
  /** true, gdy to wywołanie faktycznie zaciągnęło kanały (odświeżenie w tle). */
  didIngest?: boolean;
};

const NewsInput = z
  .object({
    limit: z.number().int().min(5).max(200).optional().default(60),
    /** Zawęża do newsów dotyczących jednego instrumentu. */
    symbol: z.string().min(1).max(32).optional(),
    /**
     * true = zaciągnij kanały (gdy minął próg) przed odpowiedzią — strona woła
     * to w tle. false = od razu to, co jest w bazie.
     */
    refresh: z.boolean().optional().default(false),
  })
  .optional();

export const getMarketNews = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => NewsInput.parse(input))
  .handler(async ({ data, context }): Promise<MarketNews> => {
    const limit = data?.limit ?? 60;
    const { supabase, userId } = context;

    const { ingestNews, loadWatchlist } = await import("./ingest.server");
    const symbols = await loadWatchlist(supabase, userId);
    const assets = symbols.map(assetBySymbol).filter((a): a is MarketAsset => Boolean(a));

    // Jeden zaciąg naraz na proces i nie częściej niż co próg — kanały RSS
    // żyją szybciej niż notowania, ale ocena każdej paczki kosztuje
    // wywołanie modelu.
    let ingestErrors: string[] = [];
    let didIngest = false;
    // Po zimnym starcie pamięć jest pusta — próg liczymy od ostatniego
    // zaciągu zapisanego w bazie (job sesji zaciąga newsy dwa razy dziennie).
    if (data?.refresh && lastNewsIngestAt === 0) {
      const { data: last } = await supabase
        .from("market_news_items")
        .select("fetched_at")
        .order("fetched_at", { ascending: false })
        .limit(1);
      const t = last?.[0]?.fetched_at ? Date.parse(last[0].fetched_at) : NaN;
      if (Number.isFinite(t)) lastNewsIngestAt = t;
    }
    if (data?.refresh && Date.now() - lastNewsIngestAt > MIN_NEWS_REFRESH_MS) {
      didIngest = true;
      const keys = await loadModelKeys(supabase, userId);
      newsInFlight ??= ingestNews(supabase, userId, assets, keys)
        .then((result) => {
          lastNewsIngestAt = Date.now();
          return result.errors;
        })
        .finally(() => {
          newsInFlight = null;
        });
      // Uchwyt trzymamy lokalnie: `finally` powyżej zeruje pole, więc
      // odczytanie go po await bywałoby już nullem.
      const pending = newsInFlight;
      ingestErrors = await pending.catch((err: unknown) => [
        err instanceof Error ? err.message : String(err),
      ]);
    }

    // Czytamy szerzej niż `limit`, bo wydźwięk MUSI być liczony z całego
    // strumienia, a nie z tego, co zostało po filtrze — inaczej kliknięcie
    // „pokaż newsy dla BTC" przeliczałoby wydźwięk wszystkich instrumentów
    // na podstawie samych newsów o BTC.
    const scanLimit = Math.min(limit * 3, 200);
    const { data: rows, error } = await supabase
      .from("market_news_items")
      .select(
        "id, guid, title, link, source, published_at, feed_tag, symbols, impact, impact_score, summary_pl, classified_by",
      )
      .order("published_at", { ascending: false, nullsFirst: false })
      .limit(scanLimit);
    if (error) throw new Error(error.message);

    const all: MarketNewsItem[] = (rows ?? []).map((r) => ({
      guid: r.guid,
      title: r.title,
      link: r.link,
      source: r.source,
      publishedAt: r.published_at,
      feedTag: r.feed_tag ?? "",
      symbols: r.symbols ?? [],
      impact: (r.impact as MarketImpact | null) ?? "neutral",
      impactScore: r.impact_score ?? 0,
      summaryPl: r.summary_pl,
      classifiedBy: r.classified_by === "ai" ? "ai" : "heuristic",
    }));

    // Zdrowie kanałów z bazy (to, co naprawdę wjechało na produkcji), nie
    // z ostatniego zaciągu — ten bywa pominięty przez próg odświeżania.
    const healthRows = await fetchAllPages<{
      feed_tag: string | null;
      published_at: string | null;
    }>((from, to) =>
      supabase
        .from("market_news_items")
        .select("feed_tag, published_at, guid")
        .gte("published_at", new Date(Date.now() - 7 * 86_400_000).toISOString())
        .order("published_at", { ascending: false })
        .order("guid", { ascending: true })
        .range(from, to),
    );

    const wanted = data?.symbol?.trim().toUpperCase();
    const items = wanted ? all.filter((i) => i.symbols.includes(wanted)) : all;
    const page = items.slice(0, limit);

    return {
      items: page,
      // Zawsze z pełnego strumienia — patrz komentarz przy scanLimit.
      sentiment: aggregateSentiment(all),
      aiCount: page.filter((i) => i.classifiedBy === "ai").length,
      // Powody pokazujemy tylko wtedy, gdy nie ma czego pokazać — przy
      // działającym strumieniu pojedynczy padnięty kanał to szum.
      errors: all.length === 0 ? ingestErrors : [],
      refreshedAt: new Date().toISOString(),
      feeds: feedHealth(healthRows, new Date()),
      didIngest,
    };
  });

// -------------------------------------------------------------- typer ----

export type MarketOutlook = {
  rows: OutlookRow[];
  horizonDays: number;
  /** Model, który wydał werdykty; null = same sygnały. */
  model: string | null;
  generatedAt: string;
};

const OutlookInput = z.object({ force: z.boolean().optional().default(false) }).optional();

export const getMarketOutlook = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => OutlookInput.parse(input))
  .handler(async ({ data, context }): Promise<MarketOutlook> => {
    const { supabase, userId } = context;
    const force = data?.force ?? false;

    // Przeliczenie kosztuje wywołanie modelu, a horyzont prognozy to
    // tydzień — częstsze liczenie nic nie wnosi poza rachunkiem.
    // Pusty wynik NIE jest cache'owany. Na pierwszym wejściu na stronę typer
    // i zaciąg notowań startują równolegle, więc typer potrafi odczytać
    // jeszcze pusty cache notowań — zapamiętanie tego na godzinę zostawiało
    // panel z komunikatem „za mało notowań" długo po tym, jak notowania już
    // były w bazie. (Zaobserwowane na żywo przy pierwszym uruchomieniu.)
    if (
      !force &&
      outlookCache &&
      outlookCache.rows.length > 0 &&
      Date.now() - lastOutlookAt < MIN_OUTLOOK_REFRESH_MS
    ) {
      return outlookCache;
    }

    const { buildOutlook, HORIZON_DAYS } = await import("./ingest.server");
    const keys = await loadModelKeys(supabase, userId);
    // Model woła tylko ręczne „Przelicz” (force) — zwykłe wejście na stronę
    // pokazuje werdykty z wieczornego joba i nie zjada budżetu tokenów.
    const { rows, model } = await buildOutlook(supabase, userId, keys, { record: force });

    const result: MarketOutlook = {
      rows,
      horizonDays: HORIZON_DAYS,
      model,
      generatedAt: new Date().toISOString(),
    };
    // Jak wyżej: zapamiętujemy tylko wynik, który cokolwiek zawiera.
    if (result.rows.length > 0) {
      outlookCache = result;
      lastOutlookAt = Date.now();
    }
    return result;
  });

// --------------------------------------------- skuteczność (backtest) ----

export type PredictionScoreboard = Scoreboard & {
  /** Dzisiejsze zużycie tokenów modelu wobec budżetu (budget.ts). */
  tokens?: import("./budget").BudgetState;
  /** Ile prognoz rozliczono podczas tego wywołania. */
  justResolved: number;
  /** Wnioski z rozliczonych prognoz (lessons.ts), najmocniejsze pierwsze. */
  /** rate: dla „pnl” średni wynik zagrania (ułamek, znak = zysk/strata). */
  lessons: Array<{
    kind: "direction" | "base_rate" | "pnl";
    textPl: string;
    cases: number;
    rate: number;
  }>;
  /** Ile brakuje do pierwszego wniosku (gdy lista jest pusta). */
  lessonProgress: LessonProgress;
  recent: Array<{
    symbol: string;
    madeAt: string;
    direction: PredictionDirection;
    source: PredictionSource;
    confidence: number;
    actualChangePct: number | null;
    outcome: "hit" | "miss" | null;
    rationalePl: string | null;
  }>;
};

export const getPredictionScoreboard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<PredictionScoreboard> => {
    const { supabase, userId } = context;

    // Rozliczanie przy okazji odczytu tablicy wyników: prognoza sprzed
    // tygodnia ma się rozliczyć sama, gdy ktokolwiek wejdzie na stronę.
    // Nocny job robi to samo, gdy nie wejdzie nikt.
    const { backfillPredictionContext, loadLessonInputs, resolveDuePredictions } =
      await import("./ingest.server");
    await backfillPredictionContext(supabase, userId);
    const justResolved = await resolveDuePredictions(supabase, userId);

    // Okno 60 dni, stronicowane: przy skanerze to kilkadziesiąt prognoz
    // dziennie, a cichy limit 1000 wierszy uciąłby historię.
    const since = new Date(Date.now() - 60 * 86_400_000).toISOString();
    const rows = await fetchAllPages<{
      symbol: string;
      made_at: string;
      direction: string;
      source: string;
      confidence: number;
      actual_change_pct: number | null;
      outcome: string | null;
      outcome_fixed_band: string | null;
      flat_band_pct: number | null;
      regime: string | null;
      stale: boolean;
      rationale_pl: string | null;
      horizon_days: number;
    }>((from, to) =>
      supabase
        .from("market_predictions")
        .select(
          "symbol, made_at, direction, source, confidence, actual_change_pct, outcome, outcome_fixed_band, flat_band_pct, regime, stale, rationale_pl, horizon_days, id",
        )
        .eq("owner_id", userId)
        .gte("made_at", since)
        .order("made_at", { ascending: false })
        .order("id", { ascending: true })
        .range(from, to),
    );

    // Zużycie tokenów modelu dziś — do licznika w panelu.
    const { budgetState, warsawDay } = await import("./budget");
    const day = warsawDay();
    const { data: usageRows } = await supabase
      .from("market_model_usage")
      .select("purpose, tokens_in, tokens_out")
      .eq("owner_id", userId)
      .eq("used_on", day);
    const tokens = budgetState(usageRows ?? [], day);

    const scored = (rows ?? []).map((r) => ({
      source: toPredictionSource(r.source),
      direction: r.direction as PredictionDirection,
      symbol: r.symbol,
      outcome: (r.outcome as "hit" | "miss" | null) ?? null,
      actualChangePct: r.actual_change_pct === null ? null : Number(r.actual_change_pct),
      outcomeFixedBand: (r.outcome_fixed_band as "hit" | "miss" | null) ?? null,
      regime: r.regime,
      stale: r.stale,
      horizonDays: r.horizon_days,
    }));

    // Te same wnioski, które dostaje model w wariancie „z wnioskami" — panel
    // pokazuje dokładnie to, czego typer się nauczył, nie osobną interpretację.
    const { deriveLessons, lessonProgress } = await import("./lessons");
    // Te same wnioski co w prompcie: z horyzontu głównego, a dopóki ich nie
    // ma — z 7-dniowego.
    const { HORIZON_DAYS: MAIN_H, CONTROL_HORIZON } = await import("./ingest.server");
    let lessonInputs = await loadLessonInputs(supabase, userId, MAIN_H, "ai");
    let lessonH = MAIN_H;
    if (deriveLessons(lessonInputs, Date.now(), { horizonDays: MAIN_H }).length === 0) {
      lessonInputs = await loadLessonInputs(supabase, userId, CONTROL_HORIZON, "ai");
      lessonH = CONTROL_HORIZON;
    }
    const lessons = deriveLessons(lessonInputs, Date.now(), { horizonDays: lessonH }).map((l) => ({
      kind: l.kind,
      textPl: l.textPl,
      cases: l.cases,
      rate: l.rate,
    }));

    return {
      ...buildScoreboard(scored),
      tokens,
      lessons,
      lessonProgress: lessonProgress(lessonInputs),
      justResolved,
      recent: (rows ?? []).slice(0, 25).map((r) => ({
        symbol: r.symbol,
        madeAt: r.made_at,
        direction: r.direction as PredictionDirection,
        source: toPredictionSource(r.source),
        confidence: r.confidence,
        actualChangePct: r.actual_change_pct === null ? null : Number(r.actual_change_pct),
        outcome: (r.outcome as "hit" | "miss" | null) ?? null,
        rationalePl: r.rationale_pl,
      })),
    };
  });

/** Katalog instrumentów dla wyszukiwarki w UI — bez odpytywania sieci. */
// ------------------------------------------------------------ mózg AI ----

export type AiBrain = {
  /** Horyzont prognoz, z których pochodzą dzisiejsze wnioski (2, a bez nich 7). */
  horizonDays: number;
  windowDays: number;
  /** Dzisiejsze wnioski — dokładnie te, które dostaje „AI z wnioskami”. */
  lessons: Array<{
    kind: "direction" | "base_rate" | "pnl";
    textPl: string;
    cases: number;
    weeks: number;
  }>;
  progress: LessonProgress;
  /** Oś czasu każdego wniosku (z market_predictions.lessons), aktywne najpierw. */
  timeline: LessonSpan[];
  /** Z czego się uczy: rozliczone prognozy w oknie wniosków. */
  funnel: { total: number; bySource: Record<string, number>; byClass: Record<string, number> };
  /** Wnioski w akcji: gdzie „AI z wnioskami” zdecydowało inaczej niż „AI”. */
  divergences: Divergence[];
  divergenceScore: { settled: number; learnedRight: number; plainRight: number };
};

/**
 * Podsumowanie „Mózg AI” w /rynki: czego „AI z wnioskami” się nauczyło, od
 * kiedy, z czego i co to zmieniło. Same odczyty z bazy, zero tokenów.
 */
export const getAiBrain = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AiBrain> => {
    const { supabase, userId } = context;
    const { loadLessonInputs, HORIZON_DAYS, CONTROL_HORIZON } = await import("./ingest.server");
    const { deriveLessons, lessonProgress, LESSON_WINDOW_DAYS } = await import("./lessons");
    const { divergenceScore, divergences, learningFunnel, lessonTimeline } =
      await import("./brain");

    // dzisiejsze wnioski — ta sama ścieżka co w typerze (buildOutlook)
    let horizonDays = HORIZON_DAYS;
    let inputs = await loadLessonInputs(supabase, userId, HORIZON_DAYS, "ai");
    let lessons = deriveLessons(inputs, Date.now(), { horizonDays });
    if (lessons.length === 0) {
      const control = await loadLessonInputs(supabase, userId, CONTROL_HORIZON, "ai");
      const fromControl = deriveLessons(control, Date.now(), { horizonDays: CONTROL_HORIZON });
      if (fromControl.length > 0) {
        horizonDays = CONTROL_HORIZON;
        inputs = control;
        lessons = fromControl;
      }
    }

    const since = new Date(Date.now() - LESSON_WINDOW_DAYS * 86_400_000).toISOString();
    const history = await fetchAllPages<{ made_on: string | null; lessons: unknown }>((from, to) =>
      supabase
        .from("market_predictions")
        .select("made_on, lessons, id")
        .eq("owner_id", userId)
        .eq("source", "ai_learned")
        .not("lessons", "is", null)
        .gte("made_at", since)
        .order("made_at", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to),
    );
    const today = new Date().toISOString().slice(0, 10);
    const timeline = lessonTimeline(
      history.flatMap((r) =>
        r.made_on && Array.isArray(r.lessons)
          ? [
              {
                madeOn: r.made_on,
                lessons: r.lessons.filter((x): x is string => typeof x === "string"),
              },
            ]
          : [],
      ),
      lessons.map((l) => l.textPl),
      today,
    );

    const settled = await fetchAllPages<{ source: string; symbol: string }>((from, to) =>
      supabase
        .from("market_predictions")
        .select("source, symbol, id")
        .eq("owner_id", userId)
        .eq("stale", false)
        .not("outcome", "is", null)
        .gte("made_at", since)
        .order("id", { ascending: true })
        .range(from, to),
    );

    const recentSince = new Date(Date.now() - 21 * 86_400_000).toISOString();
    const pairs = await fetchAllPages<{
      symbol: string;
      made_on: string | null;
      source: string;
      direction: string;
      confidence: number;
      rationale_pl: string | null;
      outcome: string | null;
      actual_change_pct: number | null;
    }>((from, to) =>
      supabase
        .from("market_predictions")
        .select(
          "symbol, made_on, source, direction, confidence, rationale_pl, outcome, actual_change_pct, id",
        )
        .eq("owner_id", userId)
        .eq("stale", false)
        .eq("horizon_days", HORIZON_DAYS)
        .in("source", ["ai", "ai_learned"])
        .gte("made_at", recentSince)
        .order("made_at", { ascending: false })
        .order("id", { ascending: true })
        .range(from, to),
    );
    const brainRows = pairs.flatMap((r): BrainPrediction[] =>
      r.made_on
        ? [
            {
              symbol: r.symbol,
              madeOn: r.made_on,
              source: r.source,
              direction: r.direction,
              confidence: r.confidence,
              rationalePl: r.rationale_pl,
              outcome: r.outcome === "hit" || r.outcome === "miss" ? r.outcome : null,
              actualChangePct: r.actual_change_pct === null ? null : Number(r.actual_change_pct),
            },
          ]
        : [],
    );
    const allDivergences = divergences(brainRows, 1000);

    return {
      horizonDays,
      windowDays: LESSON_WINDOW_DAYS,
      lessons: lessons.map((l) => ({
        kind: l.kind,
        textPl: l.textPl,
        cases: l.cases,
        weeks: l.weeks,
      })),
      progress: lessonProgress(inputs),
      timeline,
      funnel: learningFunnel(settled),
      divergences: allDivergences.slice(0, 8),
      divergenceScore: divergenceScore(allDivergences),
    };
  });

/** Ostatnia cena i zmiana dnia każdego instrumentu z katalogu (lista obok wykresu). */
export type CatalogQuote = CatalogQuoteRow;

type QuoteRow = { symbol: string; quote_date: string; close: number };

/**
 * Ceny CAŁEGO katalogu z cache'u notowań — bez żadnego zapytania do
 * zewnętrznych API (te wypełnia wieczorny job dla wszystkich instrumentów
 * i takt rynku dla obserwowanych). Dzięki temu lista pokazuje cenę także
 * przy instrumentach, których nie obserwujesz.
 *
 * `days` = zakres wykresu: zmiana w liście liczy się od pierwszego notowania
 * w tym zakresie. Bez ciągnięcia całej historii — tylko ostatnie dwa
 * tygodnie i krótkie okno na początku zakresu.
 */
export const getCatalogQuotes = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({ days: z.number().int().min(7).max(1000).optional() })
      .optional()
      .parse(input),
  )
  .handler(async ({ context, data }): Promise<Record<string, CatalogQuote>> => {
    const { supabase } = context;
    const symbols = MARKET_ASSETS.map((a) => a.symbol);
    const recentFrom = rangeStart(14);
    const window = (from: string, to: string | null) =>
      fetchAllPages<QuoteRow>((a, b) => {
        let q = supabase
          .from("market_quotes")
          .select("symbol, quote_date, close")
          .in("symbol", symbols)
          .gte("quote_date", from);
        if (to) q = q.lt("quote_date", to);
        return q
          .order("quote_date", { ascending: true })
          .order("symbol", { ascending: true })
          .range(a, b);
      });
    const since = data?.days ? rangeStart(data.days) : undefined;
    // Okno startowe: 10 dni od początku zakresu łapie pierwsze notowanie
    // także po długim weekendzie / świętach. Gdy zakres jest krótszy niż
    // dwa tygodnie, wystarczy jedno zapytanie.
    const early = since !== undefined && since < recentFrom;
    const startTo = early ? rangeStart(Math.max(data!.days! - 10, 14)) : null;
    const [recent, start] = await Promise.all([
      window(early ? recentFrom : (since ?? recentFrom), null),
      early ? window(since!, startTo) : Promise.resolve([] as QuoteRow[]),
    ]);
    return catalogQuotes([...start, ...recent], since);
  });

export const getAssetCatalog = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => ({
    assets: MARKET_ASSETS.map((a) => ({
      symbol: a.symbol,
      label: a.label,
      assetClass: a.assetClass,
      currency: a.currency,
      hint: a.hint,
    })),
  }));

export type { SignalDirection };
