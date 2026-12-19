// FUNDUSZ (PLAN.md, S3.2) — przeliczenie i zapis do tabel.
//
// Cała historia od pierwszej prognozy liczona od nowa (src/lib/fund/fund.ts),
// potem podmiana wierszy właściciela: portfele upsertem (stałe id), a
// zlecenia / pozycje / wycena — usuń i wstaw. Bez modelu AI, zero tokenów.
// Wołane z nocnego joba (scripts/markets-daily.ts) po rozliczeniu prognoz.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import { fetchAllPages } from "@/lib/db/paginate";
import type { PricePoint } from "@/lib/markets/series";
import { addDays, DEFAULT_RULES, type LiveEvent } from "./engine";
import {
  buildFund,
  frozenBefore,
  navDrift,
  type FundRun,
  type HistoryDrift,
  type PredictionRow,
} from "./fund";
import { BASKET_SYMBOLS, CONTROL_HORIZON, MAIN_HORIZON } from "./players";
import { parseFundSettings, rulesForPlayer, type FundSettings } from "./settings";

type Db = SupabaseClient<Database>;

/** Horyzonty prognoz, na których grają gracze funduszu (players.ts). */
const HORIZONS = [MAIN_HORIZON, CONTROL_HORIZON];
/** Zapas notowań przed startem — wycena w dzień bez sesji bierze ostatnią. */
const QUOTES_LEAD_DAYS = 10;
const CHUNK = 500;

const pln = (v: number): number => Math.round(v * 100) / 100;

type Insert<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Insert"];

/** Wynik symulacji → wiersze tabel. Czyste, testowane. */
export function fundRows(run: FundRun, ownerId: string, portfolioIds: Map<string, string>) {
  const orders: Insert<"fund_orders">[] = [];
  const positions: Insert<"fund_positions">[] = [];
  const nav: Insert<"fund_nav_daily">[] = [];
  for (const p of run.players) {
    const portfolio_id = portfolioIds.get(p.key);
    if (!portfolio_id) continue;
    for (const t of p.result.trades) {
      orders.push({
        owner_id: ownerId,
        portfolio_id,
        symbol: t.symbol,
        side: t.side,
        units: t.units,
        price: t.price,
        fx_rate: t.fxRate,
        notional_pln: pln(t.notionalPln),
        fee_pln: pln(t.feePln),
        realized_pln: t.realizedPln === null ? null : pln(t.realizedPln),
        signal_on: t.signalOn,
        executed_on: t.executedOn,
        prediction_id: t.predictionId,
        direction: t.direction,
        confidence: Math.round(t.confidence),
        reason: t.reason,
      });
    }
    const exits = new Map(p.result.live.map((l) => [l.symbol, l]));
    for (const h of p.result.holdings) {
      const l = exits.get(h.symbol);
      positions.push({
        owner_id: ownerId,
        portfolio_id,
        symbol: h.symbol,
        units: h.units,
        cost_pln: pln(h.costPln),
        value_pln: pln(h.valuePln),
        as_of: run.end,
        ref_px: l?.refPx ?? null,
        stop_pct: l?.stop ?? null,
        take_pct: l?.take ?? null,
        expires_on: l?.expiresOn ?? null,
      });
    }
    for (const n of p.result.nav) {
      nav.push({
        owner_id: ownerId,
        portfolio_id,
        nav_date: n.date,
        nav_pln: pln(n.navPln),
        cash_pln: pln(n.cashPln),
        invested_pln: pln(n.investedPln),
      });
    }
  }
  return { orders, positions, nav };
}

export type FundSummary = {
  start: string | null;
  /** Zamrożone dni, które symulacja policzyła inaczej niż zapisano (null = zgodne). */
  historyDrift?: HistoryDrift | null;
  players: {
    key: string;
    label: string;
    returnPct: number;
    trades: number;
    kind?: string;
    /** Wycena na koniec (zł) i zmiana od poprzedniego dnia (%) — dla widgetu. */
    navPln?: number;
    dayPct?: number | null;
  }[];
};

/**
 * Przelicza fundusz w pamięci, bez zapisu — przebieg na żywo potrzebuje
 * aktualnego stanu (czekające zlecenia, pozycje z progami), a zapisuje
 * dopiero, gdy coś się wydarzyło.
 */
/**
 * Kolumny prognoz dla funduszu. `made_at` jest konieczne: bez niego żadna
 * prognoza nie może się zrealizować w przebiegu na żywo (silnik realizuje
 * tylko po cenie zaobserwowanej PO chwili postawienia prognozy).
 */
export const PREDICTION_COLUMNS =
  "id, symbol, source, made_on, made_at, direction, confidence, rationale_pl, stale, horizon_days";

/** Ustawienia funduszu właściciela (brak wiersza = domyślne). */
export async function loadFundSettings(db: Db, ownerId: string): Promise<FundSettings> {
  const { data, error } = await db
    .from("fund_settings")
    .select("settings")
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (error) throw new Error(`fund_settings: ${error.message}`);
  return parseFundSettings(data?.settings ?? null);
}

/** Dane wejściowe symulacji: prognozy, notowania, zdarzenia na żywo. */
export type FundData = {
  predictions: PredictionRow[];
  closes: Map<string, PricePoint[]>;
  events: Map<string, LiveEvent[]>;
  settings: FundSettings;
};

export async function loadFundData(
  db: Db,
  ownerId: string,
  today = new Date().toISOString().slice(0, 10),
  preloaded?: FundSettings,
): Promise<FundData | null> {
  const settings = preloaded ?? (await loadFundSettings(db, ownerId));
  type Row = Omit<PredictionRow, "made_on"> & { made_on: string | null; stale: boolean };
  const predictions = await fetchAllPages<Row>((from, to) =>
    db
      .from("market_predictions")
      .select(PREDICTION_COLUMNS)
      .eq("owner_id", ownerId)
      .in("horizon_days", HORIZONS)
      .gte("made_on", settings.startOn)
      .order("made_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to),
  );
  // Kopie prognoz na nieodświeżonych notowaniach (stale) nie są decyzjami —
  // tak samo pomija je panel skuteczności.
  const live = predictions.filter(
    (p): p is Row & { made_on: string } => !p.stale && p.made_on !== null,
  );
  if (live.length === 0) return null;

  const start = live.reduce((m, p) => (p.made_on < m ? p.made_on : m), live[0].made_on);
  const symbols = [
    ...new Set([...live.map((p) => p.symbol), ...BASKET_SYMBOLS, "USDPLN", "EURPLN"]),
  ];
  const quotes = await fetchAllPages<{ symbol: string; quote_date: string; close: number }>(
    (from, to) =>
      db
        .from("market_quotes")
        .select("symbol, quote_date, close")
        .in("symbol", symbols)
        .gte("quote_date", addDays(start, -QUOTES_LEAD_DAYS))
        .lte("quote_date", today)
        .order("quote_date", { ascending: true })
        .order("symbol", { ascending: true })
        .range(from, to),
  );
  const closes = new Map<string, PricePoint[]>();
  for (const q of quotes) {
    const list = closes.get(q.symbol) ?? [];
    list.push({ date: q.quote_date, close: Number(q.close) });
    closes.set(q.symbol, list);
  }

  // Zdarzenia z przebiegu na żywo (realizacje, stopy, alarmy) — per gracz.
  const eventRows = await fetchAllPages<{
    player: string;
    symbol: string;
    kind: string;
    at: string;
    price: number;
    side: string | null;
    signal_on: string | null;
    reason: string | null;
  }>((from, to) =>
    db
      .from("market_live_events")
      .select("player, symbol, kind, at, price, side, signal_on, reason, id")
      .eq("owner_id", ownerId)
      .neq("kind", "alarm_hold")
      .gte("at", `${start}T00:00:00Z`)
      .order("at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to),
  );
  const events = new Map<string, LiveEvent[]>();
  for (const e of eventRows) {
    const list = events.get(e.player) ?? [];
    list.push({
      at: e.at,
      symbol: e.symbol,
      kind: e.kind as LiveEvent["kind"],
      price: Number(e.price),
      signalOn: e.signal_on,
      side: e.side === "long" || e.side === "short" ? e.side : null,
      reason: e.reason,
    });
    events.set(e.player, list);
  }
  return { predictions: live, closes, events, settings };
}

/** Symulacja z wczytanych danych — ta sama dla rankingu i dla diagnozy. */
export function runFund(data: FundData, today: string): FundRun | null {
  return buildFund(data.predictions, data.closes, today, data.events, (player, date) =>
    rulesForPlayer(data.settings, player, date),
  );
}

export async function computeFund(
  db: Db,
  ownerId: string,
  today = new Date().toISOString().slice(0, 10),
  preloaded?: FundSettings,
): Promise<FundRun | null> {
  const data = await loadFundData(db, ownerId, today, preloaded);
  return data ? runFund(data, today) : null;
}

export async function recomputeFund(
  db: Db,
  ownerId: string,
  today = new Date().toISOString().slice(0, 10),
  opts: PersistOptions = {},
): Promise<FundSummary> {
  const run = await computeFund(db, ownerId, today);
  if (!run) return { start: null, players: [] };
  return persistFund(db, ownerId, run, { today, ...opts });
}

export type PersistOptions = {
  /** Dziś (YYYY-MM-DD) — od niego liczy się granica zamrożenia. */
  today?: string;
  /**
   * TYLKO jednorazowe przywrócenie historii (market-diagnose, tryb
   * restore-fund-history) po naprawie błędu, który ją przepisał. Zwykłe
   * przeliczenia nigdy tego nie ustawiają.
   */
  rewritePast?: boolean;
};

/**
 * Zapis wyniku przeliczenia: portfele (upsert), zlecenia/pozycje/wycena.
 * HISTORII NIE PRZEPISUJEMY: zlecenia i wyceny z dni przed
 * frozenBefore(today) są tylko dopisywane, nigdy nadpisywane ani usuwane.
 * Jeśli symulacja tych dni wyszła inaczej niż zapisana, to błąd (zmiana
 * reguł wstecz) — wychodzi w historyDrift i w logu, a zapis jej nie utrwala.
 */
export async function persistFund(
  db: Db,
  ownerId: string,
  run: FundRun,
  opts: PersistOptions = {},
): Promise<FundSummary> {
  const today = opts.today ?? new Date().toISOString().slice(0, 10);
  const frozen = opts.rewritePast ? null : frozenBefore(today);
  // KOLEJNOŚĆ MA ZNACZENIE: najpierw nowe wiersze, dopiero potem usunięcie
  // starych. Wcześniej było odwrotnie i odrzucony insert (2026-11-01:
  // ograniczenie executed_on > signal_on przy realizacji w ciągu dnia)
  // zostawiał fundusz pusty aż do następnego udanego przeliczenia.
  const computedAt = new Date().toISOString();

  // 1. Portfele — id graczy (nowi gracze dostają wiersz od razu).
  const { data: existing, error: exErr } = await db
    .from("fund_portfolios")
    .select("id, player")
    .eq("owner_id", ownerId);
  if (exErr) throw new Error(`fund_portfolios: ${exErr.message}`);
  const ids = new Map((existing ?? []).map((p) => [p.player, p.id]));
  const missing = run.players.filter((p) => !ids.has(p.key));
  if (missing.length > 0) {
    const { data: created, error } = await db
      .from("fund_portfolios")
      .upsert(
        missing.map((p) => ({
          owner_id: ownerId,
          player: p.key,
          label: p.label,
          kind: p.kind,
          start_cash_pln: DEFAULT_RULES.startCashPln,
          started_on: run.start,
        })),
        { onConflict: "owner_id,player" },
      )
      .select("id, player");
    if (error) throw new Error(`fund_portfolios: ${error.message}`);
    for (const p of created ?? []) ids.set(p.player, p.id);
  }
  const idList = run.players.map((p) => ids.get(p.key)).filter((x): x is string => !!x);
  const all = fundRows(run, ownerId, ids);
  const isOpen = (date: string): boolean => frozen === null || date >= frozen;
  const rows = {
    ...all,
    orders: all.orders.filter((o) => isOpen(o.executed_on)),
    nav: all.nav.filter((n) => isOpen(n.nav_date)),
  };
  const frozenNav = all.nav.filter((n) => !isOpen(n.nav_date));

  // 1a. Strażnik: zamrożone dni w bazie kontra symulacja.
  let historyDrift: HistoryDrift | null = null;
  if (frozen !== null && frozenNav.length > 0) {
    const stored = await fetchAllPages<{ portfolio_id: string; nav_date: string; nav_pln: number }>(
      (from, to) =>
        db
          .from("fund_nav_daily")
          .select("portfolio_id, nav_date, nav_pln")
          .in("portfolio_id", idList)
          .lt("nav_date", frozen)
          .order("portfolio_id", { ascending: true })
          .order("nav_date", { ascending: true })
          .range(from, to),
    );
    historyDrift = navDrift(
      stored.map((r) => ({ key: `${r.portfolio_id}|${r.nav_date}`, navPln: Number(r.nav_pln) })),
      frozenNav.map((r) => ({ key: `${r.portfolio_id}|${r.nav_date}`, navPln: r.nav_pln })),
    );
    if (historyDrift) {
      console.warn(
        `[fund] UWAGA: symulacja zmieniła ${historyDrift.days} zamrożonych wycen (max ${historyDrift.maxPln.toFixed(0)} zł, od ${historyDrift.firstKey.split("|")[1]}) — historia w bazie zostaje bez zmian.`,
      );
    }
  }

  // 2. Zlecenia: wstaw nowe, a gdy coś się nie uda — wycofaj wstawione;
  //    stare usuwamy dopiero po udanym wstawieniu wszystkich.
  const oldOrders = await fetchAllPages<{ id: string }>((from, to) => {
    let q = db.from("fund_orders").select("id").in("portfolio_id", idList);
    if (frozen !== null) q = q.gte("executed_on", frozen);
    return q.order("id", { ascending: true }).range(from, to);
  });
  const inserted: string[] = [];
  try {
    for (let i = 0; i < rows.orders.length; i += CHUNK) {
      const { data, error } = await db
        .from("fund_orders")
        .insert(rows.orders.slice(i, i + CHUNK))
        .select("id");
      if (error) throw new Error(`fund_orders: ${error.message}`);
      inserted.push(...(data ?? []).map((r) => r.id));
    }
  } catch (err) {
    await deleteIds(db, inserted);
    throw err;
  }
  await deleteIds(
    db,
    oldOrders.map((o) => o.id),
  );

  // 3. Pozycje i wycena: upsert po kluczu głównym, potem usunięcie tego, czego już nie ma.
  for (let i = 0; i < rows.positions.length; i += CHUNK) {
    const { error } = await db
      .from("fund_positions")
      .upsert(rows.positions.slice(i, i + CHUNK), { onConflict: "portfolio_id,symbol" });
    if (error) throw new Error(`fund_positions: ${error.message}`);
  }
  const { data: posNow } = await db
    .from("fund_positions")
    .select("portfolio_id, symbol")
    .in("portfolio_id", idList);
  const keep = new Set(rows.positions.map((p) => `${p.portfolio_id}|${p.symbol}`));
  for (const p of posNow ?? []) {
    if (keep.has(`${p.portfolio_id}|${p.symbol}`)) continue;
    await db
      .from("fund_positions")
      .delete()
      .eq("portfolio_id", p.portfolio_id)
      .eq("symbol", p.symbol);
  }
  for (let i = 0; i < rows.nav.length; i += CHUNK) {
    const { error } = await db
      .from("fund_nav_daily")
      .upsert(rows.nav.slice(i, i + CHUNK), { onConflict: "portfolio_id,nav_date" });
    if (error) throw new Error(`fund_nav_daily: ${error.message}`);
  }
  // Zamrożone dni: tylko brakujące (ON CONFLICT DO NOTHING), nigdy nadpisanie.
  for (let i = 0; i < frozenNav.length; i += CHUNK) {
    const { error } = await db.from("fund_nav_daily").upsert(frozenNav.slice(i, i + CHUNK), {
      onConflict: "portfolio_id,nav_date",
      ignoreDuplicates: true,
    });
    if (error) throw new Error(`fund_nav_daily: ${error.message}`);
  }
  await db.from("fund_nav_daily").delete().in("portfolio_id", idList).lt("nav_date", run.start);
  await db.from("fund_nav_daily").delete().in("portfolio_id", idList).gt("nav_date", run.end);

  // 4. Metryki portfeli na końcu — dopiero gdy reszta jest zapisana.
  const { error: upErr } = await db.from("fund_portfolios").upsert(
    run.players.map((p) => ({
      owner_id: ownerId,
      player: p.key,
      label: p.label,
      kind: p.kind,
      start_cash_pln: DEFAULT_RULES.startCashPln,
      started_on: run.start,
      metrics: p.metrics as unknown as Json,
      cash_pln: pln(p.result.cashPln),
      computed_at: computedAt,
    })),
    { onConflict: "owner_id,player" },
  );
  if (upErr) throw new Error(`fund_portfolios: ${upErr.message}`);

  return {
    start: run.start,
    historyDrift,
    players: run.players.map((p) => ({
      key: p.key,
      label: p.label,
      returnPct: p.metrics.returnPct,
      trades: p.metrics.trades,
      kind: p.kind,
      navPln: p.result.nav.at(-1)?.navPln ?? DEFAULT_RULES.startCashPln,
      dayPct: (() => {
        const n = p.result.nav;
        const a = n.at(-2)?.navPln;
        const b = n.at(-1)?.navPln;
        return a && b ? (b / a - 1) * 100 : null;
      })(),
    })),
  };
}

/** Id idą w adresie żądania — paczki po 150 UUID mieszczą się w limicie URL. */
const DELETE_CHUNK = 150;

async function deleteIds(db: Db, ids: string[]): Promise<void> {
  for (let i = 0; i < ids.length; i += DELETE_CHUNK) {
    const { error } = await db
      .from("fund_orders")
      .delete()
      .in("id", ids.slice(i, i + DELETE_CHUNK));
    if (error) throw new Error(`fund_orders (czyszczenie): ${error.message}`);
  }
}
