/**
 * Pomiar reguł ryzyka funduszu, każda osobno (workflow „Market diagnose”,
 * tryb rules-ab). TYLKO ODCZYT: nic nie zapisuje do bazy.
 *
 *   npx tsx scripts/fund-rules-ab.ts
 *
 * Ta sama symulacja co ranking (loadFundData + buildFund), na całej historii,
 * w wariantach: bez nowych reguł, każda reguła sama, wszystkie, wszystkie bez
 * jednej. Do tego rozbicie wyniku na klasy aktywów i strony (long/short),
 * żeby było widać, skąd bierze się różnica. Wypisuje same agregaty.
 */
import { appendFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/integrations/supabase/types";
import { jobConfig } from "../src/lib/jobs/jobRun";
import { loadFundData } from "../src/lib/fund/fund.server";
import { buildFund, type FundRun } from "../src/lib/fund/fund";
import { type FundRules } from "../src/lib/fund/engine";
import { rulesForPlayer } from "../src/lib/fund/settings";
import { assetBySymbol } from "../src/lib/markets/assets";

function emit(text: string) {
  console.log(text);
  const summary = process.env.GITHUB_STEP_SUMMARY;
  if (summary) appendFileSync(summary, `${text}\n`);
}

const OFF: Partial<FundRules> = {
  stopMultByClass: {},
  volTargetDaily: null,
  maxShortShare: null,
  oversoldGuard: null,
};
const ON: Record<string, Partial<FundRules>> = {
  vol: { volTargetDaily: 0.03 },
  cryptoStop: { stopMultByClass: { crypto: 1.5 } },
  shortCap: { maxShortShare: 0.6 },
  oversold: { oversoldGuard: { rsi: 35, rangePct: 15 } },
};
const ALL: Partial<FundRules> = Object.assign({}, OFF, ...Object.values(ON));

const variants: [string, Partial<FundRules>][] = [
  ["stare (bez nowych)", OFF],
  ...Object.entries(ON).map(
    ([k, v]) => [`tylko ${k}`, { ...OFF, ...v }] as [string, Partial<FundRules>],
  ),
  ["wszystkie nowe", ALL],
  // Bez nadpisań: tak, jak liczy ranking — ery z RULE_ERAS (stare do 18.12).
  ["OBECNE (ery)", {}],
  ...Object.keys(ON).map(
    (k) => [`wszystkie bez ${k}`, { ...ALL, ...pick(OFF, k) }] as [string, Partial<FundRules>],
  ),
];

function pick(off: Partial<FundRules>, key: string): Partial<FundRules> {
  const field: Record<string, keyof FundRules> = {
    vol: "volTargetDaily",
    cryptoStop: "stopMultByClass",
    shortCap: "maxShortShare",
    oversold: "oversoldGuard",
  };
  const f = field[key];
  return { [f]: off[f] } as Partial<FundRules>;
}

const pct = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`;
const zl = (v: number) => `${v >= 0 ? "+" : ""}${Math.round(v).toLocaleString("pl-PL")} zł`;

/** Zrealizowany wynik transakcji per klasa × strona (zamknięcia pozycji). */
function breakdown(
  run: FundRun,
  key: string,
): Map<string, { pnl: number; n: number; notional: number }> {
  const p = run.players.find((x) => x.key === key)!;
  const out = new Map<string, { pnl: number; n: number; notional: number }>();
  for (const t of p.result.trades) {
    const cls = assetBySymbol(t.symbol)?.assetClass ?? "?";
    // sprzedaż zamyka long, kupno z realizedPln zamyka short
    if (t.realizedPln === null) {
      const side = t.side === "buy" ? "long" : "short";
      const k = `${cls} ${side}`;
      const cur = out.get(k) ?? { pnl: 0, n: 0, notional: 0 };
      cur.notional += t.notionalPln;
      out.set(k, cur);
      continue;
    }
    const side = t.side === "sell" ? "long" : "short";
    const k = `${cls} ${side}`;
    const cur = out.get(k) ?? { pnl: 0, n: 0, notional: 0 };
    cur.pnl += t.realizedPln;
    cur.n += 1;
    out.set(k, cur);
  }
  return out;
}

async function main(): Promise<void> {
  const cfg = jobConfig();
  const db = createClient<Database>(cfg.url, cfg.serviceRoleKey, {
    auth: { persistSession: false },
  });
  const today = new Date().toISOString().slice(0, 10);
  const data = await loadFundData(db, cfg.ownerId, today);
  if (!data) {
    emit("Brak danych funduszu.");
    return;
  }
  const runs = new Map<string, FundRun>();
  for (const [name, v] of variants) {
    const run = buildFund(data.predictions, data.closes, today, data.events, (player, date) => ({
      ...rulesForPlayer(data.settings, player, date),
      ...v,
    }));
    if (run) runs.set(name, run);
  }
  const first = runs.values().next().value as FundRun;
  const players = first.players.map((p) => ({ key: p.key, label: p.label }));
  const lines: string[] = [`# Reguły funduszu — pomiar (od ${first.start} do ${today})`, ""];
  lines.push(`| wariant | ${players.map((p) => p.label).join(" | ")} |`);
  lines.push(`|---|${players.map(() => "---").join("|")}|`);
  for (const [name, run] of runs) {
    lines.push(
      `| ${name} | ${players
        .map((p) => {
          const r = run.players.find((x) => x.key === p.key)!;
          return `${pct(r.metrics.returnPct)} (DD ${r.metrics.maxDrawdownPct.toFixed(1)}%, ${r.metrics.trades} tr.)`;
        })
        .join(" | ")} |`,
    );
  }

  // Wynik dzienny do 18.12 i od 19.12, wariant stary vs wszystkie nowe.
  lines.push("", "## Wycena w kluczowe dni (stare → wszystkie nowe)");
  for (const p of players) {
    const a = runs.get("stare (bez nowych)")!.players.find((x) => x.key === p.key)!.result.nav;
    const b = runs.get("wszystkie nowe")!.players.find((x) => x.key === p.key)!.result.nav;
    const at = (n: typeof a, d: string) => n.filter((x) => x.date <= d).at(-1)?.navPln ?? NaN;
    const days = ["2026-11-15", "2026-11-30", "2026-12-10", "2026-12-18", today];
    lines.push(
      `- ${p.label}: ${days.map((d) => `${d.slice(5)} ${Math.round(at(a, d))}→${Math.round(at(b, d))}`).join(", ")}`,
    );
  }

  // Skąd różnica: zrealizowany wynik per klasa × strona.
  for (const key of ["ai_7d", "ai", "signals", "ai_learned"]) {
    const label = players.find((p) => p.key === key)?.label ?? key;
    lines.push("", `## ${label}: zrealizowany wynik per klasa × strona`);
    lines.push("| klasa strona | stare | vol | cryptoStop | shortCap | oversold | wszystkie |");
    lines.push("|---|---|---|---|---|---|---|");
    const cols = [
      "stare (bez nowych)",
      "tylko vol",
      "tylko cryptoStop",
      "tylko shortCap",
      "tylko oversold",
      "wszystkie nowe",
    ];
    const maps = cols.map((c) => breakdown(runs.get(c)!, key));
    const keys = [...new Set(maps.flatMap((m) => [...m.keys()]))].sort();
    for (const k of keys) {
      lines.push(
        `| ${k} | ${maps
          .map((m) => {
            const x = m.get(k);
            return x ? `${zl(x.pnl)} (${x.n}, otw. ${Math.round(x.notional / 1000)}k)` : "—";
          })
          .join(" | ")} |`,
      );
    }
    const exits = cols.map((c) => runs.get(c)!.players.find((x) => x.key === key)!.metrics.exits);
    lines.push(
      `| wyjścia stop/take/horyzont | ${exits.map((e) => (e ? `${e.stopLoss}/${e.takeProfit}/${e.horizon}` : "—")).join(" | ")} |`,
    );
  }

  // Ile mnożnik zmienności zmniejszał stawki (per klasa, sygnały AI 2-dniowe).
  lines.push("", "## Mnożnik stawki z reguły zmienności (0,03 / σ dzienna, max 1)");
  const sig = new Map<string, number[]>();
  for (const p of data.predictions) {
    const cls = assetBySymbol(p.symbol)?.assetClass ?? "?";
    const s = data.closes.get(p.symbol) ?? [];
    const upto = s.filter((x) => x.date <= p.made_on).slice(-21);
    if (upto.length < 6) continue;
    const r = upto.slice(1).map((x, i) => Math.log(x.close / upto[i].close));
    const m = r.reduce((a, b) => a + b, 0) / r.length;
    const sd = Math.sqrt(r.reduce((a, b) => a + (b - m) ** 2, 0) / (r.length - 1));
    if (!(sd > 0)) continue;
    const list = sig.get(cls) ?? [];
    list.push(Math.min(1, 0.03 / sd));
    sig.set(cls, list);
  }
  for (const [cls, list] of sig) {
    const avg = list.reduce((a, b) => a + b, 0) / list.length;
    const cut = list.filter((x) => x < 1).length;
    lines.push(`- ${cls}: średnio ×${avg.toFixed(2)}, zmniejszone ${cut} z ${list.length} prognoz`);
  }
  emit(lines.join("\n"));
}

main().catch((err) => {
  console.log(`::error::${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
