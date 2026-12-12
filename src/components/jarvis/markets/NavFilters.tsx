// Filtry krzywych kapitału funduszu: okres (7 / 14 / 30 dni / całość) i —
// w rankingu — którzy gracze są na wykresie. Rzędy przełączników to
// role="group" + aria-pressed, więc w trybie 3D „dane w przestrzeni" czytają
// się jako świecący tekst z podkreśleniem, a nie pudełka.

import { cn } from "@/lib/utils";
import type { FundPlayer, FundView } from "@/lib/fund/fund.functions";
import { NAV_RANGES, rangeUseful, type NavRangeId } from "@/lib/fund/navRange";
import { PLAYER_COLOR } from "./fundFormat";
import { Swatch } from "./Swatch";

const chip = (active: boolean) =>
  cn(
    "font-display flex shrink-0 items-center gap-1.5 rounded px-2 py-1 text-[9px] @min-[480px]:text-[10px] uppercase tracking-[0.16em] transition-colors",
    active ? "bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground",
  );

export function NavRangeFilter({
  nav,
  value,
  onChange,
}: {
  nav: FundView["nav"];
  value: NavRangeId;
  onChange: (v: NavRangeId) => void;
}) {
  const options = NAV_RANGES.filter((r) => r.id === value || rangeUseful(nav, r.id));
  // Historia krótsza niż tydzień — jedyną opcją byłaby „Całość”.
  if (options.length < 2) return null;
  return (
    <div
      role="group"
      aria-label="Okres wykresu"
      className="no-scrollbar flex min-w-0 items-center gap-1 overflow-x-auto overflow-y-hidden"
    >
      <span className="font-display mr-1 shrink-0 text-[8px] @min-[480px]:text-[10px] uppercase tracking-[0.22em] text-muted-foreground/70">
        Okres
      </span>
      {options.map((r) => (
        <button
          key={r.id}
          type="button"
          aria-pressed={value === r.id}
          onClick={() => onChange(r.id)}
          className={chip(value === r.id)}
        >
          {r.label}
        </button>
      ))}
    </div>
  );
}

/** Legenda, która jest też filtrem: klik chowa / pokazuje gracza. */
export function NavPlayerFilter({
  players,
  hidden,
  onToggle,
  onShowAll,
  onSolo,
}: {
  players: FundPlayer[];
  hidden: ReadonlySet<string>;
  onToggle: (key: string) => void;
  onShowAll: () => void;
  /** Tylko gracze AI (bez punktów odniesienia) — najczęstsze porównanie. */
  onSolo: (keys: string[]) => void;
}) {
  const ai = players.filter((p) => p.kind === "source").map((p) => p.key);
  const onlyAi =
    ai.length > 0 &&
    ai.length < players.length &&
    players.every((p) => hidden.has(p.key) !== ai.includes(p.key));
  return (
    <div
      role="group"
      aria-label="Gracze na wykresie"
      className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-1"
    >
      <button
        type="button"
        aria-pressed={hidden.size === 0}
        onClick={onShowAll}
        className={chip(hidden.size === 0)}
      >
        Wszyscy
      </button>
      {ai.length > 0 && ai.length < players.length && (
        <button
          type="button"
          aria-pressed={onlyAi}
          onClick={() => onSolo(ai)}
          className={chip(onlyAi)}
        >
          Tylko AI
        </button>
      )}
      {players.map((p) => {
        const on = !hidden.has(p.key);
        return (
          <button
            key={p.key}
            type="button"
            aria-pressed={on}
            onClick={() => onToggle(p.key)}
            className={cn(chip(false), !on && "opacity-45 line-through")}
            title={on ? "Ukryj na wykresie" : "Pokaż na wykresie"}
          >
            <Swatch
              color={PLAYER_COLOR[p.key] ?? "var(--muted-foreground)"}
              dashed={p.kind !== "source"}
            />
            <span className={on ? "text-foreground/85" : undefined}>{p.label}</span>
          </button>
        );
      })}
    </div>
  );
}
