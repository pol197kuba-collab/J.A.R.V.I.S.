// Karta gracza funduszu (/rynki): klik w gracza w rankingu. Analitycznie, ale
// po ludzku: wynik, portfel teraz (z zyskiem/stratą i kierunkiem dnia),
// historia pozycji — co kupił, kiedy, po ile, kiedy sprzedał i ile na tym
// zarobił — a pełna lista transakcji zwinięta na końcu.

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { EmptyState } from "@/components/jarvis/fuel/chrome";
import { assetBySymbol } from "@/lib/markets/assets";
import { formatPrice } from "@/lib/markets/series";
import {
  getFundPlayer,
  type FundHolding,
  type FundPlayer,
  type FundTrade,
  type FundView,
} from "@/lib/fund/fund.functions";
import { navStats, sliceNav, type NavRangeId } from "@/lib/fund/navRange";
import { FundNavChart } from "./FundNavChart";
import { NavRangeFilter } from "./NavFilters";
import { exitLevels, type ExitLevel } from "@/lib/fund/exits";
import { episodes, type Episode } from "@/lib/fund/history";
import { PLAYER_STYLE } from "@/lib/fund/players";
import { describeSettings, settingsFor, type FundSettings } from "@/lib/fund/settings";
import { exposure, leverageTone, type PlayerSummary } from "@/lib/fund/summary";
import { isWaiting } from "@/lib/fund/verdict";
import { Fold } from "./Fold";
import { PLAYER_COLOR, pctFmt, plnFmt, shortDate, signColor, zlFmt } from "./fundFormat";
import { Swatch } from "./Swatch";

const name = (symbol: string) => assetBySymbol(symbol)?.label ?? symbol;
const price = (symbol: string, v: number | null) => {
  if (v === null || !Number.isFinite(v)) return "—";
  const cur = assetBySymbol(symbol)?.currency;
  return cur ? formatPrice(v, cur) : plnFmt(v, 2);
};

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <p className="font-display mt-6 text-[9px] sm:text-[10px] uppercase tracking-[0.25em] text-primary/70">
      {children}
    </p>
  );
}

function Stat({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div className="min-w-0">
      <p className="font-display truncate text-[8px] sm:text-[10px] uppercase tracking-widest text-muted-foreground">
        {label}
      </p>
      <p
        className="font-mono text-[13px] font-bold"
        style={{ color: color ?? "var(--foreground)" }}
      >
        {value}
      </p>
    </div>
  );
}

function DayChange({ change }: { change: number | null }) {
  if (change === null) return null;
  const color =
    change > 0.05
      ? "var(--success)"
      : change < -0.05
        ? "var(--destructive)"
        : "var(--muted-foreground)";
  return (
    <span style={{ color }} title="Zmiana ceny instrumentu w ostatniej sesji">
      {" "}
      · dziś {pctFmt(change, 1)}
    </span>
  );
}

function ExitPart({
  label,
  level,
  symbol,
  color,
  title,
}: {
  label: string;
  level: ExitLevel;
  symbol: string;
  color: string;
  title: string;
}) {
  return (
    <span title={title}>
      <span style={{ color }}>{label}</span> {price(symbol, level.price)}
      {level.distancePct !== null && ` (${pctFmt(level.distancePct, 1)})`}
    </span>
  );
}

/** SL / TP i koniec horyzontu otwartej pozycji; nic, gdy gracz ich nie ma. */
function ExitLine({ h, short }: { h: FundHolding; short: boolean }) {
  const lv = exitLevels(short ? "short" : "long", h.refPx, h.stopPct, h.takePct, h.last);
  if (!lv.stop && !lv.take && !h.expiresOn) return null;
  const parts: React.ReactNode[] = [];
  if (lv.stop)
    parts.push(
      <ExitPart
        key="sl"
        label="SL"
        level={lv.stop}
        symbol={h.symbol}
        color="var(--destructive)"
        title="Stop-loss: przy tej cenie pozycja zamknie się ze stratą. W nawiasie: ile cena musi się jeszcze ruszyć od obecnej."
      />,
    );
  if (lv.take)
    parts.push(
      <ExitPart
        key="tp"
        label="TP"
        level={lv.take}
        symbol={h.symbol}
        color="var(--success)"
        title="Take-profit: przy tej cenie pozycja zamknie się z zyskiem. W nawiasie: ile cena musi się jeszcze ruszyć od obecnej."
      />,
    );
  if (h.expiresOn)
    parts.push(
      <span
        key="exp"
        title="Koniec horyzontu prognozy — bez nowego potwierdzenia pozycja zostanie wtedy zamknięta."
      >
        do {shortDate(h.expiresOn)}
      </span>,
    );
  return (
    <p className="min-w-0 break-words pl-5 font-mono text-[10px] sm:text-[11px] text-muted-foreground">
      {parts.map((p, i) => (
        <span key={i}>
          {i > 0 && " · "}
          {p}
        </span>
      ))}
    </p>
  );
}

function HoldingRow({ h, open }: { h: FundHolding; open: Episode | undefined }) {
  const short = h.units < 0;
  const pl = h.valuePln - h.costPln;
  const plPct = h.costPln !== 0 ? (pl / Math.abs(h.costPln)) * 100 : null;
  const units = plnFmt(Math.abs(h.units), Math.abs(h.units) < 10 ? 4 : 0);
  const Icon = short ? ArrowDownRight : ArrowUpRight;
  return (
    <li className="min-w-0 border-b border-primary/10 py-2.5">
      <div className="flex min-w-0 items-baseline gap-2">
        <Icon
          className={`h-3.5 w-3.5 shrink-0 self-center ${short ? "text-destructive" : "text-success"}`}
          aria-hidden
        />
        <p className="min-w-0 flex-1 truncate text-xs text-foreground">
          {name(h.symbol)}
          <span className="ml-1.5 font-display text-[8px] sm:text-[10px] uppercase tracking-widest text-muted-foreground">
            {short ? "na spadek" : "na wzrost"}
          </span>
        </p>
        <span
          className="shrink-0 font-mono text-[12px] font-bold"
          style={{ color: signColor(pl) }}
          title="Wynik niezrealizowany: wartość teraz − koszt wejścia"
        >
          {zlFmt(pl)}
        </span>
      </div>
      <div className="mt-0.5 flex min-w-0 items-baseline gap-2 pl-5">
        <p className="min-w-0 flex-1 break-words font-mono text-[10px] sm:text-[11px] text-muted-foreground">
          {short ? "Sprzedał" : "Kupił"} {units} szt.
          {open && ` ${shortDate(open.openedOn)}`}
          {open && ` po ${price(h.symbol, open.entryPrice)}`} · {plnFmt(Math.abs(h.costPln))} zł
        </p>
        {plPct !== null && (
          <span
            className="shrink-0 font-mono text-[10px] sm:text-[11px]"
            style={{ color: signColor(pl) }}
          >
            {pctFmt(plPct, 1)}
          </span>
        )}
      </div>
      <p className="min-w-0 break-words pl-5 font-mono text-[10px] sm:text-[11px] text-muted-foreground">
        Teraz {price(h.symbol, h.last)} · {short ? "odkup" : "wartość"}{" "}
        {plnFmt(Math.abs(h.valuePln))} zł
        <DayChange change={h.change1d} />
      </p>
      <ExitLine h={h} short={short} />
    </li>
  );
}

function EpisodeRow({ e }: { e: Episode }) {
  const closed = e.closedOn !== null;
  return (
    <li className="min-w-0 border-b border-primary/10 py-2.5">
      <div className="flex min-w-0 items-baseline gap-2">
        {e.side === "long" ? (
          <ArrowUpRight className="h-3.5 w-3.5 shrink-0 self-center text-success" aria-hidden />
        ) : (
          <ArrowDownRight
            className="h-3.5 w-3.5 shrink-0 self-center text-destructive"
            aria-hidden
          />
        )}
        <span className="min-w-0 flex-1 truncate text-xs text-foreground">
          {e.side === "long" ? "Kupno" : "Krótka sprzedaż"} · {name(e.symbol)}
        </span>
        <span
          className="shrink-0 font-mono text-[11px] font-bold"
          style={{ color: closed ? signColor(e.realizedPln) : "var(--muted-foreground)" }}
        >
          {closed ? zlFmt(e.realizedPln) : "otwarta"}
        </span>
      </div>
      <p className="mt-0.5 pl-5 font-mono text-[10px] sm:text-[11px] text-muted-foreground">
        {shortDate(e.openedOn)} po {price(e.symbol, e.entryPrice)} ({plnFmt(e.entryPln)} zł)
        {closed
          ? ` → ${shortDate(e.closedOn!)} po ${price(e.symbol, e.exitPrice)}`
          : e.exitPrice !== null
            ? ` · częściowo zamknięta po ${price(e.symbol, e.exitPrice)}, ${zlFmt(e.realizedPln)}`
            : ""}
        {closed && e.returnPct !== null && ` · ${pctFmt(e.returnPct, 1)}`}
      </p>
      {e.reason && (
        <p className="mt-0.5 line-clamp-2 min-w-0 break-words pl-5 text-[11px] leading-snug text-foreground/65">
          {e.reason}
        </p>
      )}
    </li>
  );
}

function TradeRow({ t }: { t: FundTrade }) {
  const closing = t.realizedPln !== null;
  const action =
    t.side === "buy" ? (closing ? "Odkup" : "Kupno") : closing ? "Sprzedaż" : "Krótka sprzedaż";
  return (
    <li className="flex min-w-0 items-baseline gap-2 border-b border-primary/10 py-1.5 text-[11px]">
      <span className="w-11 shrink-0 font-mono text-[10px] sm:text-[11px] text-muted-foreground">
        {shortDate(t.executedOn)}
      </span>
      <span className="min-w-0 flex-1 truncate text-foreground/90">
        {action} {name(t.symbol)}
        <span className="ml-1 font-mono text-[10px] sm:text-[11px] text-muted-foreground">
          {plnFmt(t.units, t.units < 10 ? 4 : 0)} × {price(t.symbol, t.price)}
        </span>
      </span>
      <span className="shrink-0 font-mono text-[10px] sm:text-[11px] text-foreground/80">
        {plnFmt(t.notionalPln)} zł
      </span>
      {closing && (
        <span
          className="w-16 shrink-0 text-right font-mono text-[10px] sm:text-[11px]"
          style={{ color: signColor(t.realizedPln ?? 0) }}
        >
          {zlFmt(t.realizedPln ?? 0)}
        </span>
      )}
    </li>
  );
}

export function FundPlayerSheet({
  player,
  summary,
  settings,
  onOpenChange,
  positions = [],
  nav = [],
}: {
  player: FundPlayer | null;
  summary: PlayerSummary | undefined;
  settings: FundSettings | undefined;
  onOpenChange: (open: boolean) => void;
  /** Pozycje gracza z getFund (od razu, bez czekania na historię) — do ekspozycji. */
  positions?: ReadonlyArray<{ valuePln: number }>;
  /** Krzywe kapitału wszystkich graczy (z getFund) — karta rysuje tylko swoją. */
  nav?: FundView["nav"];
}) {
  const [range, setRange] = useState<NavRangeId>("all");
  const shownNav = useMemo(() => sliceNav(nav, range), [nav, range]);
  const stats = useMemo(() => (player ? navStats(shownNav, player.key) : null), [shownNav, player]);
  const fetchPlayer = useServerFn(getFundPlayer);
  const detail = useQuery({
    queryKey: ["fund-player", player?.key],
    queryFn: () => fetchPlayer({ data: { player: player!.key } }),
    enabled: Boolean(player),
    staleTime: 60_000,
  });
  const history = useMemo(() => episodes(detail.data?.trades ?? []), [detail.data]);
  const closed = history.filter((e) => e.closedOn !== null);
  const wins = closed.filter((e) => e.realizedPln > 0).length;
  const openBySymbol = useMemo(
    () => new Map(history.filter((e) => e.closedOn === null).map((e) => [e.symbol, e])),
    [history],
  );
  const holdings = detail.data?.holdings ?? [];
  const openPl = holdings.reduce((a, h) => a + h.valuePln - h.costPln, 0);
  const openCost = holdings.reduce((a, h) => a + Math.abs(h.costPln), 0);

  const m = player?.metrics ?? null;
  const exp = player ? exposure(positions, player.navPln) : null;
  const tone = leverageTone(exp?.leverage ?? null);
  const toneColor =
    tone === "risk" ? "var(--destructive)" : tone === "warn" ? "var(--warning)" : undefined;
  const waiting = player ? isWaiting(player) : false;
  const rules =
    player?.kind === "source" && settings
      ? describeSettings(settingsFor(settings, player.key))
      : "zasady domyślne — punkt odniesienia";

  return (
    <Sheet open={player !== null} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="no-scrollbar w-full overflow-y-auto overflow-x-hidden sm:max-w-lg"
      >
        {player && (
          <>
            <SheetHeader>
              <SheetTitle className="font-display flex items-center gap-2 text-[12px] uppercase tracking-[0.3em] text-primary">
                <Swatch
                  color={PLAYER_COLOR[player.key] ?? "var(--muted-foreground)"}
                  dashed={player.kind !== "source"}
                />
                {player.label}
              </SheetTitle>
              <SheetDescription className="text-[11px]">{rules}</SheetDescription>
            </SheetHeader>

            {PLAYER_STYLE[player.key] && (
              <div className="mt-3 min-w-0 border-l border-primary/30 pl-3">
                <p className="font-display text-[9px] sm:text-[10px] uppercase tracking-[0.25em] text-primary/70">
                  Jak gra
                </p>
                <p className="mt-1 break-words text-[12px] leading-relaxed text-foreground/85">
                  {PLAYER_STYLE[player.key].how}
                </p>
                <p className="mt-1.5 break-words text-[11px] leading-relaxed text-muted-foreground">
                  {PLAYER_STYLE[player.key].character}
                </p>
              </div>
            )}

            <div className="mt-4 grid grid-cols-3 gap-3">
              <Stat
                label="Wynik"
                value={m && !waiting ? pctFmt(m.returnPct) : "—"}
                color={m && !waiting ? signColor(m.returnPct * 100) : undefined}
              />
              <Stat
                label="W złotówkach"
                value={zlFmt(summary?.totalPln ?? player.navPln - 100_000)}
                color={signColor(summary?.totalPln ?? player.navPln - 100_000)}
              />
              <Stat label="Własne środki" value={`${plnFmt(player.navPln)} zł`} />
              <Stat
                label="Trafione pozycje"
                value={closed.length ? `${wins} z ${closed.length}` : "—"}
              />
              <Stat
                label="Obsunięcie"
                value={m ? pctFmt(m.maxDrawdownPct, 1) : "—"}
                color={m && m.maxDrawdownPct < 0 ? "var(--destructive)" : undefined}
              />
              <Stat
                label="Dźwignia"
                value={exp?.leverage == null ? "—" : `${plnFmt(exp.leverage, 1)}×`}
                color={toneColor}
              />
              <Stat label="Na wzrost" value={`${plnFmt(exp?.longPln ?? 0)} zł`} />
              <Stat label="Na spadek" value={`${plnFmt(exp?.shortPln ?? 0)} zł`} />
              <Stat label="Razem w grze" value={`${plnFmt(exp?.grossPln ?? 0)} zł`} />
            </div>
            {exp && exp.shortPln > 0.5 && (
              <p className="mt-2 min-w-0 break-words font-mono text-[10px] sm:text-[11px] leading-relaxed text-muted-foreground">
                Gotówka na koncie ({plnFmt(player.cashPln)} zł) zawiera wpływy z krótkiej sprzedaży
                — to pożyczone papiery, które trzeba odkupić ({plnFmt(exp.shortPln)} zł), nie wolne
                środki. Własne środki = gotówka − odkup + pozycje na wzrost.
              </p>
            )}
            {tone !== "calm" && exp?.leverage != null && (
              <p
                className="mt-1 font-mono text-[10px] sm:text-[11px] leading-relaxed"
                style={{ color: toneColor }}
              >
                Pozycje warte {plnFmt(exp.leverage, 1)}× własnych środków — ruch rynku o 10% to ok.{" "}
                {plnFmt(exp.leverage * 10, 0)}% wyniku.
              </p>
            )}

            {!waiting && (
              <div className="@container">
                <SectionTitle>Kapitał w czasie</SectionTitle>
                {stats === null ? (
                  <p className="mt-2 font-mono text-[10px] sm:text-[11px] text-muted-foreground">
                    Wykres pojawi się po drugim dniu gry.
                  </p>
                ) : (
                  <>
                    <div className="mt-2">
                      <NavRangeFilter nav={nav} value={range} onChange={setRange} />
                    </div>
                    <p className="mt-1.5 min-w-0 break-words font-mono text-[10px] sm:text-[11px] text-muted-foreground">
                      {range === "all" ? "Od startu" : "W tym okresie"}{" "}
                      <span className="font-bold" style={{ color: signColor(stats.changePln) }}>
                        {zlFmt(stats.changePln)} ({pctFmt(stats.changePct, 1)})
                      </span>{" "}
                      · szczyt {plnFmt(stats.high)} zł ({shortDate(stats.highOn)}) · dołek{" "}
                      {plnFmt(stats.low)} zł ({shortDate(stats.lowOn)})
                    </p>
                    <FundNavChart nav={shownNav} players={[player]} highlight={player.key} />
                  </>
                )}
              </div>
            )}

            {detail.isLoading ? (
              <EmptyState>Wczytywanie historii…</EmptyState>
            ) : detail.isError ? (
              <EmptyState>Nie udało się wczytać historii gracza</EmptyState>
            ) : (
              <>
                <SectionTitle>Portfel teraz</SectionTitle>
                {holdings.length === 0 ? (
                  <p className="mt-2 font-mono text-[10px] sm:text-[11px] text-muted-foreground">
                    Sama gotówka: {plnFmt(player.cashPln)} zł.
                  </p>
                ) : (
                  <>
                    <p className="mt-1 min-w-0 break-words font-mono text-[10px] sm:text-[11px] text-muted-foreground">
                      {holdings.length} otwartych · weszło za {plnFmt(openCost)} zł · wynik teraz{" "}
                      <span className="font-bold" style={{ color: signColor(openPl) }}>
                        {zlFmt(openPl)}
                        {openCost > 0 && ` (${pctFmt((openPl / openCost) * 100, 1)})`}
                      </span>
                    </p>
                    <ul className="mt-1">
                      {holdings.map((h) => (
                        <HoldingRow key={h.symbol} h={h} open={openBySymbol.get(h.symbol)} />
                      ))}
                    </ul>
                  </>
                )}

                <SectionTitle>Historia pozycji</SectionTitle>
                {history.length === 0 ? (
                  <p className="mt-2 font-mono text-[10px] sm:text-[11px] text-muted-foreground">
                    Jeszcze żadnej transakcji.
                  </p>
                ) : (
                  <ul className="mt-1">
                    {history.map((e) => (
                      <EpisodeRow key={`${e.symbol}-${e.openedOn}-${e.side}`} e={e} />
                    ))}
                  </ul>
                )}

                {(detail.data?.trades.length ?? 0) > 0 && (
                  <Fold title="Wszystkie transakcje" hint={String(detail.data!.trades.length)}>
                    <ul>
                      {detail.data!.trades.map((t, i) => (
                        <TradeRow key={`${t.executedOn}-${t.symbol}-${i}`} t={t} />
                      ))}
                    </ul>
                  </Fold>
                )}
              </>
            )}
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
