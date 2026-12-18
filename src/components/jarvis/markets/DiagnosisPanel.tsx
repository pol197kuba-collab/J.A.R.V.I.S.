// DIAGNOZA BOTÓW (/rynki): skąd wynik każdego gracza, co zmieniły wnioski
// i ile był wart każdy wniosek. Dane: market_diagnoses (diagnosis.ts),
// liczone co wieczór po funduszu i na żądanie. Panel tylko pokazuje —
// liczby i zdania ustaleń policzył kod. Historia: każdy dzień osobno.

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Chips, EmptyState, PanelHint } from "@/components/jarvis/fuel/chrome";
import {
  DIAGNOSIS_QUERY_ROOT,
  diagnosisQueryKey,
  getDiagnosis,
  recomputeDiagnosisNow,
} from "@/lib/markets/diagnosis.functions";
import { sortCalibration } from "@/lib/markets/diagnosis";
import type {
  Attribution,
  DiagnosisReport,
  EpisodeView,
  Finding,
  Slice,
} from "@/lib/markets/diagnosis";
import { REGIME_LABEL_PL, isMarketRegime } from "@/lib/markets/regime";
import { cn } from "@/lib/utils";
import { Fold } from "./Fold";

const pln = (v: number): string =>
  `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.round(Math.abs(v)).toLocaleString("pl-PL")} zł`;
const pct = (v: number): string =>
  `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toLocaleString("pl-PL", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })}%`;
const tone = (v: number): string =>
  v > 0 ? "var(--success)" : v < 0 ? "var(--destructive)" : "var(--muted-foreground)";
const day = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("pl-PL", { day: "2-digit", month: "2-digit" });
const regimePl = (r: string | null) => (r && isMarketRegime(r) ? REGIME_LABEL_PL[r] : "—");
const DIR_PL: Record<string, string> = { up: "wzrost", down: "spadek", flat: "bez zmian" };

const SEVERITY: Record<Finding["severity"], { color: string; label: string }> = {
  high: { color: "var(--destructive)", label: "ważne" },
  medium: { color: "var(--warning)", label: "uwaga" },
  info: { color: "var(--primary)", label: "info" },
};

function SubTitle({ children }: { children: React.ReactNode }) {
  return (
    <p className="font-display mt-5 text-[9px] @min-[480px]:text-[10px] uppercase tracking-[0.25em] text-primary/70">
      {children}
    </p>
  );
}

/** Lista wkładów z paskiem proporcjonalnym do |zł|. */
function Slices({ title, slices }: { title: string; slices: Slice[] }) {
  if (slices.length === 0) return null;
  const max = Math.max(...slices.map((s) => Math.abs(s.pnl)), 1);
  return (
    <div className="mt-3 min-w-0">
      <p className="font-mono text-[10px] @min-[480px]:text-[11px] uppercase tracking-widest text-muted-foreground">
        {title}
      </p>
      <ul className="mt-1 space-y-1">
        {slices.map((s) => (
          <li
            key={s.key}
            className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3"
          >
            <div className="min-w-0">
              <p className="truncate text-[12px] @max-[380px]:text-[11px] text-foreground/90">
                {s.label}
                <span className="ml-1 font-mono text-[10px] text-muted-foreground">
                  ({s.episodes})
                </span>
              </p>
              <div
                className="mt-0.5 h-[3px] rounded-full"
                style={{
                  width: `${Math.max(2, (Math.abs(s.pnl) / max) * 100)}%`,
                  background: `color-mix(in oklab, ${tone(s.pnl)} 70%, transparent)`,
                }}
              />
            </div>
            <span
              className="font-mono text-[12px] @max-[380px]:text-[11px] tabular-nums"
              style={{ color: tone(s.pnl) }}
            >
              {pln(s.pnl)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Episode({ e }: { e: EpisodeView }) {
  return (
    <li
      className="min-w-0 border-l-2 pl-3"
      style={{ borderColor: `color-mix(in oklab, ${tone(e.pnl)} 60%, transparent)` }}
    >
      <p className="min-w-0 break-words text-[12px] leading-snug text-foreground/90">
        <b>{e.label}</b> · {e.side === "long" ? "kupno" : "krótka sprzedaż"} {day(e.openedOn)}→
        {e.closedOn ? day(e.closedOn) : "otwarta"} ·{" "}
        <span className="font-mono tabular-nums" style={{ color: tone(e.pnl) }}>
          {pln(e.pnl)}
        </span>
        {e.shockPnl !== 0 && (
          <span className="font-mono text-[11px] text-muted-foreground">
            {" "}
            (szok {pln(e.shockPnl)})
          </span>
        )}
      </p>
      <p className="mt-0.5 min-w-0 break-words font-mono text-[10px] @min-[480px]:text-[11px] text-muted-foreground">
        pewność {e.confidence}% · {regimePl(e.regime)}
        {e.counterpart &&
          ` · AI bez wniosków: ${DIR_PL[e.counterpart.direction] ?? e.counterpart.direction} ${e.counterpart.confidence}%`}
        {e.features?.rsi != null && ` · RSI ${e.features.rsi}`}
        {e.features?.mom5 != null && ` · mom5 ${e.features.mom5}%`}
      </p>
      {e.rationale && (
        <p className="mt-0.5 min-w-0 break-words text-[11px] leading-snug text-foreground/70">
          {e.rationale}
        </p>
      )}
      {e.lessons.map((l) => (
        <p key={l} className="mt-0.5 min-w-0 break-words text-[11px] leading-snug text-warning/90">
          wniosek: {l}
        </p>
      ))}
    </li>
  );
}

function WindowView({ w }: { w: Attribution }) {
  return (
    <div className="min-w-0">
      <p className="mt-3 font-mono text-[12px] tabular-nums text-foreground/90">
        {day(w.from)} → {day(w.to)}:{" "}
        <b style={{ color: tone(w.change) }}>
          {pln(w.change)} ({pct(w.changePct)})
        </b>
        {Math.abs(w.otherPln) >= 1 && (
          <span className="text-muted-foreground"> · koszty dźwigni i inne {pln(w.otherPln)}</span>
        )}
      </p>
      <div className="grid grid-cols-2 gap-x-6 @max-[560px]:grid-cols-1">
        <Slices title="Instrumenty" slices={w.bySymbol} />
        <div className="min-w-0">
          <Slices title="Strona" slices={w.bySide} />
          <Slices title="Klasa" slices={w.byClass} />
        </div>
        <Slices title="Sytuacja rynkowa" slices={w.byRegime} />
        <Slices title="Wyjście z pozycji" slices={w.byExit} />
        <Slices title="Pewność (= stawka i dźwignia)" slices={w.byConfidence} />
        {w.byRsi && <Slices title="Strona i RSI przy wejściu" slices={w.byRsi} />}
      </div>
      {w.shocks.count > 0 && (
        <>
          <SubTitle>
            Gwałtowne ruchy · {w.shocks.count} · {pln(w.shocks.pnl)}
          </SubTitle>
          <ul className="mt-2 space-y-1.5">
            {w.shocks.top.map((s) => (
              <li key={`${s.date}${s.symbol}`} className="min-w-0">
                <p className="min-w-0 break-words text-[12px] text-foreground/90">
                  {day(s.date)} <b>{s.label}</b> {pct(s.movePct)} (
                  {s.sigmas.toLocaleString("pl-PL")}σ) →{" "}
                  <span className="font-mono" style={{ color: tone(s.pnl) }}>
                    {pln(s.pnl)}
                  </span>
                </p>
                {s.headlines.map((h) => (
                  <p
                    key={h}
                    className="min-w-0 break-words text-[11px] leading-snug text-muted-foreground"
                  >
                    „{h}”
                  </p>
                ))}
              </li>
            ))}
          </ul>
        </>
      )}
      {w.worst.length > 0 && (
        <>
          <SubTitle>Najgorsze pozycje</SubTitle>
          <ul className="mt-2 space-y-2.5">
            {w.worst.map((e) => (
              <Episode key={`${e.symbol}${e.openedOn}`} e={e} />
            ))}
          </ul>
        </>
      )}
      {w.best.length > 0 && (
        <Fold title="Najlepsze pozycje" hint={`${w.best.length}`}>
          <ul className="space-y-2.5">
            {w.best.map((e) => (
              <Episode key={`${e.symbol}${e.openedOn}`} e={e} />
            ))}
          </ul>
        </Fold>
      )}
    </div>
  );
}

export function DiagnosisReportView({ r }: { r: DiagnosisReport }) {
  const players = r.players.filter((p) => p.windows.length > 0);
  const [playerKey, setPlayerKey] = useState(
    players.find((p) => p.key === "ai_learned")?.key ?? players[0]?.key ?? "",
  );
  const player = players.find((p) => p.key === playerKey) ?? players[0];
  const [windowKey, setWindowKey] = useState<Attribution["key"]>("since_peak");
  const win = player?.windows.find((w) => w.key === windowKey) ?? player?.windows[0];

  return (
    <div className="min-w-0">
      {/* Ustalenia */}
      <SubTitle>Ustalenia</SubTitle>
      {r.findings.length === 0 ? (
        <p className="mt-2 text-[12px] text-muted-foreground">Brak wyraźnych ustaleń.</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {r.findings.map((f) => (
            <li
              key={f.text}
              className="min-w-0 border-l-2 pl-3"
              style={{
                borderColor: `color-mix(in oklab, ${SEVERITY[f.severity].color} 70%, transparent)`,
              }}
            >
              <p className="min-w-0 break-words text-[12px] leading-snug text-foreground/90">
                <span
                  className="font-mono text-[10px] uppercase"
                  style={{ color: SEVERITY[f.severity].color }}
                >
                  {SEVERITY[f.severity].label}
                </span>{" "}
                {f.text}
              </p>
            </li>
          ))}
        </ul>
      )}

      {/* Skąd wynik */}
      {player && (
        <>
          <SubTitle>Skąd wynik</SubTitle>
          <div className="mt-2 flex flex-wrap gap-2">
            <Chips
              ariaLabel="Gracz"
              options={players.map((p) => ({ value: p.key, label: p.label }))}
              value={player.key}
              onChange={setPlayerKey}
            />
            <Chips
              ariaLabel="Okres"
              options={player.windows.map((w) => ({
                value: w.key,
                label:
                  w.key === "since_peak"
                    ? "od szczytu"
                    : w.key === "last14"
                      ? "14 dni"
                      : "od startu",
              }))}
              value={win?.key ?? "all"}
              onChange={setWindowKey}
            />
          </div>
          <p className="mt-2 font-mono text-[11px] text-muted-foreground">
            szczyt {day(player.peak.date)} · {Math.round(player.peak.nav).toLocaleString("pl-PL")}{" "}
            zł · od szczytu{" "}
            <span style={{ color: tone(player.drawdownPct) }}>{pct(player.drawdownPct)}</span>
          </p>
          {win && <WindowView key={`${player.key}${win.key}`} w={win} />}
        </>
      )}

      {/* A/B */}
      {r.ab.pairs > 0 && (
        <Fold
          title="Wnioski vs AI bez nich"
          hint={`${pln(r.ab.deltaPln)} · ${r.ab.pairs} par`}
          defaultOpen
        >
          <p className="text-[11px] leading-snug text-muted-foreground">
            Te same instrumenty i dni. Wartość decyzji = stawka wg reguł funduszu × ruch ceny w
            horyzoncie − koszty, bez stopów. Czeka na rozliczenie: {r.ab.pending}.
          </p>
          <ul className="mt-2 space-y-1.5">
            {r.ab.categories.map((c) => (
              <li key={c.key} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-x-3">
                <p className="min-w-0 break-words text-[12px] text-foreground/90">
                  {c.label}
                  <span className="ml-1 font-mono text-[10px] text-muted-foreground">
                    {c.n}× · trafienia {c.learnedHits}/{c.aiHits}
                  </span>
                </p>
                <span
                  className="font-mono text-[12px] tabular-nums"
                  style={{ color: tone(c.deltaPln) }}
                >
                  {pln(c.deltaPln)}
                </span>
              </li>
            ))}
          </ul>
          <div className="grid grid-cols-2 gap-x-6 @max-[560px]:grid-cols-1">
            <Slices title="Różnica wg sytuacji" slices={r.ab.byRegime} />
            <Slices title="Różnica wg klasy" slices={r.ab.byClass} />
          </div>
          {r.ab.top.length > 0 && (
            <>
              <SubTitle>Największe różnice</SubTitle>
              <ul className="mt-2 space-y-2.5">
                {r.ab.top.map((p) => (
                  <li
                    key={`${p.symbol}${p.madeOn}`}
                    className="min-w-0 border-l-2 pl-3"
                    style={{
                      borderColor: `color-mix(in oklab, ${tone(p.deltaPln)} 60%, transparent)`,
                    }}
                  >
                    <p className="min-w-0 break-words text-[12px] text-foreground/90">
                      {day(p.madeOn)} <b>{p.symbol}</b> · {regimePl(p.regime)} ·{" "}
                      <span className="font-mono" style={{ color: tone(p.deltaPln) }}>
                        {pln(p.deltaPln)}
                      </span>
                    </p>
                    <p className="min-w-0 break-words font-mono text-[10px] @min-[480px]:text-[11px] text-muted-foreground">
                      z wnioskami {DIR_PL[p.learned.direction]} {p.learned.confidence}% (
                      {pln(p.learned.pln)}) · AI {DIR_PL[p.ai.direction]} {p.ai.confidence}% (
                      {pln(p.ai.pln)})
                    </p>
                    {p.learned.rationale && (
                      <p className="min-w-0 break-words text-[11px] leading-snug text-foreground/70">
                        {p.learned.rationale}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </Fold>
      )}

      {/* Wnioski */}
      {r.lessons.length > 0 && (
        <Fold title="Ile był wart każdy wniosek" hint={`${r.lessons.length}`}>
          <p className="text-[11px] leading-snug text-muted-foreground">
            Na prognozach w sytuacji wniosku: różnica w zł wobec AI bez wniosków, ile razy model go
            posłuchał i ile razy zwykłe AI i tak zrobiło to samo. Wnioski się nakładają — jedna
            prognoza może liczyć się przy kilku.
          </p>
          <ul className="mt-2 space-y-2.5">
            {r.lessons.map((l) => (
              <li
                key={l.key}
                className="min-w-0 border-l-2 pl-3"
                style={{ borderColor: `color-mix(in oklab, ${tone(l.deltaPln)} 60%, transparent)` }}
              >
                <p className="min-w-0 break-words text-[12px] leading-snug text-foreground/90">
                  {l.text}
                </p>
                <p className="mt-0.5 min-w-0 break-words font-mono text-[10px] @min-[480px]:text-[11px] text-muted-foreground">
                  <span style={{ color: tone(l.deltaPln) }}>{pln(l.deltaPln)}</span> · dotyczył{" "}
                  {l.applied} · posłuchany {l.followed} · AI i tak {l.aiAlreadyFollowed} · zmienił{" "}
                  {l.changed} · {day(l.firstSeen)}–{day(l.lastSeen)} ({l.days} dni)
                  {l.legacy && " · odtworzony ze zdania"}
                </p>
              </li>
            ))}
          </ul>
        </Fold>
      )}

      {/* Kalibracja i dane */}
      <Fold title="Kalibracja, pula wniosków, jakość danych">
        <p className="text-[12px] leading-snug text-foreground/85">
          Wnioski z {r.lessonPool.windowDays} dni: {r.lessonPool.rows} prognoz,{" "}
          {r.lessonPool.uniqueSymbolDays} różnych sytuacji (×
          {r.lessonPool.duplication.toLocaleString("pl-PL")}) —{" "}
          {r.lessonPool.bySource.map((s) => `${s.source} ${s.rows}`).join(", ")}.
        </p>
        {r.breaker && (
          <p className="mt-2 min-w-0 break-words text-[12px] leading-snug text-foreground/85">
            Bezpiecznik wniosków:{" "}
            <b className={r.breaker.off ? "text-warning" : "text-success"}>
              {r.breaker.off ? "włączony" : "wyłączony"}
            </b>{" "}
            — {r.breaker.reasonPl}.
          </p>
        )}
        {r.calibration.length > 0 && (
          <ul className="mt-3 space-y-1">
            {sortCalibration(r.calibration).map((c) => (
              <li
                key={`${c.source}${c.bucket}`}
                className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-x-3 font-mono text-[11px]"
              >
                <span className="min-w-0 truncate text-foreground/85">
                  {c.source} · {c.bucket}
                </span>
                <span className="tabular-nums text-muted-foreground">
                  {c.hitPct.toLocaleString("pl-PL")}% z {c.n} · śr.{" "}
                  <span style={{ color: tone(c.avgPln) }}>{pln(c.avgPln)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
        <PanelHint>
          Prognozy:{" "}
          {r.dataQuality.predictionsBySource.map((s) => `${s.source} ${s.rows}`).join(", ")}. Z
          migawką wejścia: {r.dataQuality.withFeatures}. „Z wnioskami”:{" "}
          {r.dataQuality.learnedWithMeta} z wnioskami jako dane, {r.dataQuality.learnedLegacy}{" "}
          odtworzonych ze zdań. Dni z AI bez „z wnioskami”: {r.dataQuality.aiDaysWithoutLearned}.
        </PanelHint>
      </Fold>
    </div>
  );
}

export function DiagnosisPanel() {
  const qc = useQueryClient();
  const [asOf, setAsOf] = useState<string | null>(null);
  const fetchDiagnosis = useServerFn(getDiagnosis);
  const recompute = useServerFn(recomputeDiagnosisNow);
  const query = useQuery({
    queryKey: diagnosisQueryKey(asOf),
    queryFn: () => fetchDiagnosis({ data: { asOf } }),
    staleTime: 10 * 60_000,
  });
  const mutation = useMutation({
    mutationFn: () => recompute(),
    onSuccess: async () => {
      setAsOf(null);
      await qc.invalidateQueries({ queryKey: DIAGNOSIS_QUERY_ROOT });
      toast.success("Diagnoza przeliczona");
    },
    onError: (err) => toast.error(`Diagnoza: ${err instanceof Error ? err.message : String(err)}`),
  });

  const current = query.data?.current ?? null;
  const history = useMemo(() => query.data?.history ?? [], [query.data]);

  const copy = async () => {
    if (!current) return;
    try {
      await navigator.clipboard.writeText(current.markdown);
      toast.success("Raport skopiowany (markdown)");
    } catch {
      toast.error("Nie udało się skopiować");
    }
  };

  return (
    <div className="min-w-0">
      <p className="text-[12px] leading-relaxed text-foreground/85">
        Skąd zysk albo strata każdego bota: instrumenty, strona, sytuacja rynkowa, sposób wyjścia,
        gwałtowne ruchy z nagłówkami z tych dni, co zmieniły wnioski i ile był wart każdy z nich.
        Liczona co wieczór po funduszu; każdy dzień zostaje w historii.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {history.length > 0 && (
          <select
            aria-label="Dzień diagnozy"
            value={current?.asOf ?? ""}
            onChange={(e) => setAsOf(e.target.value || null)}
            className="min-h-9 rounded border border-primary/25 bg-background px-2 font-mono text-[11px] text-foreground"
          >
            {history.map((h) => (
              <option key={h.asOf} value={h.asOf}>
                {h.asOf} · {h.findings} ustaleń{h.high > 0 ? ` (${h.high} ważnych)` : ""}
              </option>
            ))}
          </select>
        )}
        <button
          type="button"
          onClick={() => mutation.mutate()}
          disabled={mutation.isPending}
          className="flex min-h-9 items-center gap-1.5 rounded border border-primary/30 px-2.5 font-display text-[10px] uppercase tracking-widest text-primary transition hover:bg-primary/10 disabled:opacity-50"
        >
          <RefreshCw className={cn("h-3 w-3", mutation.isPending && "animate-spin")} aria-hidden />
          Przelicz teraz
        </button>
        {current && (
          <button
            type="button"
            onClick={copy}
            className="flex min-h-9 items-center gap-1.5 rounded border border-primary/30 px-2.5 font-display text-[10px] uppercase tracking-widest text-primary transition hover:bg-primary/10"
          >
            <Copy className="h-3 w-3" aria-hidden />
            Kopiuj raport
          </button>
        )}
      </div>
      {query.isLoading ? (
        <EmptyState>Czytam diagnozę…</EmptyState>
      ) : query.isError ? (
        <EmptyState>Nie udało się wczytać diagnozy</EmptyState>
      ) : !current ? (
        <EmptyState>
          Jeszcze nie ma diagnozy — policzy się po najbliższym przebiegu albo „Przelicz teraz”.
        </EmptyState>
      ) : (
        <>
          <p className="mt-2 font-mono text-[10px] @min-[480px]:text-[11px] text-muted-foreground">
            stan na {current.asOf} · policzona{" "}
            {new Date(current.generatedAt).toLocaleString("pl-PL", {
              day: "2-digit",
              month: "2-digit",
              hour: "2-digit",
              minute: "2-digit",
            })}{" "}
            ·{" "}
            {current.trigger === "job"
              ? "nocny przebieg"
              : current.trigger === "manual"
                ? "ręcznie"
                : "skrypt"}
          </p>
          <DiagnosisReportView key={current.asOf} r={current.report} />
        </>
      )}
    </div>
  );
}
