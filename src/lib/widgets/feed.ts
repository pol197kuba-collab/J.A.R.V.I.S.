// Linie danych dla widgetów J.A.R.V.I.S. na telefonie (Android, aplikacja Claude).
//
// Job (Market Grid, Commute Watch) zapisuje dane w tabeli widget_feeds
// (feed.server.ts), a zaplanowane zadanie Claude odczytuje je funkcją
// widget_feed osobnym kluczem i publikuje jako data.json widgetu. NIGDY przez
// log przebiegu: repozytorium jest publiczne. Czyste funkcje, bez I/O —
// kształt jest kontraktem z zadaniem, więc ma testy. Zmiana kluczy = zmiana
// zadania.

import type { FundSummary } from "@/lib/fund/fund.server";
import type { CommuteFacts } from "@/lib/commute/brief";

const r1 = (v: number) => Math.round(v * 10) / 10;

export type FundWidgetLine = {
  /** Dzień startu gry (YYYY-MM-DD). */
  start: string | null;
  players: Array<{
    /** Nazwa gracza, jak w /rynki. */
    name: string;
    /** Wynik od startu, % (1 miejsce po przecinku). */
    pct: number;
    /** Wynik od startu w zł (wycena − kapitał startowy), zaokrąglony. */
    pln: number;
    /** Zmiana od poprzedniego dnia, %; null = brak. */
    day: number | null;
    trades: number;
    /** true = gracz odniesienia (koszyk, małpa), nie bot. */
    ref: boolean;
  }>;
};

export function fundWidgetLine(fund: FundSummary, startCashPln = 100_000): FundWidgetLine {
  return {
    start: fund.start,
    players: [...fund.players]
      .sort((a, b) => b.returnPct - a.returnPct)
      .map((p) => ({
        name: p.label,
        pct: r1(p.returnPct),
        pln: Math.round((p.navPln ?? startCashPln * (1 + p.returnPct / 100)) - startCashPln),
        day: p.dayPct === null || p.dayPct === undefined ? null : r1(p.dayPct),
        trades: p.trades,
        ref: p.kind !== undefined && p.kind !== "source",
      })),
  };
}

export type CommuteWidgetLeg = {
  /** "to" = do pracy, "back" = do domu. */
  dir: "to" | "back";
  /** Planowany wyjazd i przewidywany przyjazd, HH:MM (Warszawa). */
  depart: string;
  arrive: string | null;
  /** Czas przejazdu i opóźnienie względem typowego, minuty. */
  min: number;
  delay: number | null;
  /** Najpóźniejszy wyjazd, by zdążyć (gdy ustawiono godzinę przyjazdu). */
  leaveBy: string | null;
  /** Ruch na żywo (okno wyjazdu) czy prognoza na zaplanowaną godzinę. */
  live: boolean;
  /** Dzień wyjazdu (YYYY-MM-DD) — przy prognozie to bywa jutro / poniedziałek. */
  date: string;
  /** Do 2 utrudnień: krótki opis i opóźnienie. */
  incidents: Array<{ what: string; delay: number | null }>;
  /** Objazd, gdy oszczędza czas: przez co i ile minut. */
  detour: { via: string; saves: number } | null;
};

export function commuteWidgetLeg(
  dir: "to" | "back",
  facts: CommuteFacts,
  meta: { live: boolean; date: string },
): CommuteWidgetLeg {
  return {
    dir,
    depart: facts.departHm,
    arrive: facts.arriveHm,
    min: Math.round(facts.durationMin),
    delay: facts.delayMin === null ? null : Math.round(facts.delayMin),
    leaveBy: facts.leaveByHm,
    live: meta.live,
    date: meta.date,
    incidents: facts.incidents.slice(0, 2).map((i) => ({
      what: [i.label, i.where].filter(Boolean).join(" · ").slice(0, 80),
      delay: i.delayMin === null ? null : Math.round(i.delayMin),
    })),
    detour:
      facts.detour && facts.detour.savesMin >= 1
        ? {
            via: facts.detour.via.slice(0, 2).join(", ").slice(0, 60),
            saves: Math.round(facts.detour.savesMin),
          }
        : null,
  };
}

export type WidgetFeedName = "commute" | "fund";

/**
 * Tekst do wklejenia w zaplanowane zadanie widgetu, w miejsce opisu źródła
 * danych. Klucz widać tylko raz, zaraz po utworzeniu, więc instrukcja powstaje
 * gotowa razem z nim.
 */
export function widgetTaskText(
  name: WidgetFeedName,
  access: { url: string; publishableKey: string; key: string },
): string {
  const read =
    `curl -sS -X POST "${access.url}/rest/v1/rpc/widget_feed" ` +
    `-H "apikey: ${access.publishableKey}" -H "Content-Type: application/json" ` +
    `-d '{"p_key":"${access.key}","p_name":"${name}"}'`;
  const rules =
    `Klucza nie wypisuj i nie zapisuj w data.json. Gdy odpowiedź to null albo błąd, ` +
    `niczego nie publikuj (widget zostaje z ostatnimi danymi).`;
  if (name === "fund") {
    return (
      `Zasil widget "Ranking botów" danymi funduszu botów z aplikacji J.A.R.V.I.S. ` +
      `1) Uruchom: ${read} 2) Odpowiedź to {"at", "data"}; w data są start i players[] z name, pct, ` +
      `pln, day, trades, ref. Przepisz wartości bez zmian (bez trades), posortowane od najwyższego ` +
      `pct. "at" to "at" z odpowiedzi, w UTC. Nazwy graczy zostaw po polsku. ${rules}`
    );
  }
  return (
    `Zasil widget "Dojazd" danymi dojazdu do pracy i powrotu z aplikacji J.A.R.V.I.S. ` +
    `1) Zapamiętaj bieżący czas UTC i uruchom przeliczenie: gh api -X POST ` +
    `repos/pol197kuba-collab/J.A.R.V.I.S./actions/workflows/commute-watch.yml/dispatches ` +
    `-f ref=main -f "inputs[widget]=true". Ten tryb tylko liczy trasy i niczego nie wysyła. ` +
    `2) Co ok. 30 s (najwyżej 8 razy) uruchom: ${read} aż "at" w odpowiedzi będzie późniejsze niż ` +
    `zapamiętany czas. 3) Odpowiedź to {"at", "data"}; w data jest legs[] z dir ("to" = do pracy, ` +
    `"back" = powrót), depart, arrive, min, delay, leaveBy, live, date, incidents[{what, delay}], ` +
    `detour ({via, saves} albo null). Przepisz wartości bez zmian. "at" to "at" z odpowiedzi, w UTC. ` +
    `Gdy "at" nie zrobi się nowsze, niczego nie publikuj. ${rules}`
  );
}
