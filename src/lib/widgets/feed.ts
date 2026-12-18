// Linie danych dla widgetów J.A.R.V.I.S. na telefonie (Android, aplikacja Claude).
//
// Widget nie może trzymać klucza do bazy, więc dane idą okrężnie: job
// (Market Grid, Commute Watch) wypisuje JEDNĄ linię `::notice::widget-<nazwa> {json}`,
// a zaplanowane zadanie Claude czyta ją z logu przebiegu (gh api) i
// publikuje jako data.json widgetu. Czyste funkcje, bez I/O — kształt jest
// kontraktem z zadaniem, więc ma testy. Zmiana kluczy = zmiana zadania.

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
