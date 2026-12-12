// Filtr okresu dla krzywych kapitału funduszu (/rynki): ranking i karta gracza.
// Czyste funkcje — testy w navRange.test.ts.

export type NavRangeId = "7d" | "14d" | "30d" | "all";

export const NAV_RANGES: ReadonlyArray<{ id: NavRangeId; label: string; days: number | null }> = [
  { id: "7d", label: "7 dni", days: 7 },
  { id: "14d", label: "14 dni", days: 14 },
  { id: "30d", label: "30 dni", days: 30 },
  { id: "all", label: "Całość", days: null },
];

const DAY_MS = 86_400_000;
const dayMs = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

/**
 * Wiersze z ostatnich `days` dni kalendarzowych, licząc od OSTATNIEGO dnia w
 * danych (nie od dziś — w weekend wykres nie robi się pusty). Zawsze co
 * najmniej 2 wiersze, jeśli tyle jest: z jednego punktu nie ma krzywej.
 */
export function sliceNav<T extends { date: string }>(nav: readonly T[], range: NavRangeId): T[] {
  const days = NAV_RANGES.find((r) => r.id === range)?.days ?? null;
  if (days === null || nav.length <= 2) return [...nav];
  const from = dayMs(nav[nav.length - 1].date) - (days - 1) * DAY_MS;
  const cut = nav.filter((r) => dayMs(r.date) >= from);
  return cut.length >= 2 ? cut : nav.slice(-2);
}

/** Czy zakres coś zmienia — przyciski dłuższe niż cała historia są zbędne. */
export function rangeUseful(nav: readonly { date: string }[], range: NavRangeId): boolean {
  if (range === "all") return true;
  return sliceNav(nav, range).length < nav.length;
}

export type NavStats = {
  first: number;
  last: number;
  changePln: number;
  changePct: number;
  high: number;
  highOn: string;
  low: number;
  lowOn: string;
};

/** Wynik gracza w wybranym okresie: zmiana od pierwszego punktu, szczyt i dołek. */
export function navStats(
  nav: readonly ({ date: string } & Record<string, number | string>)[],
  key: string,
): NavStats | null {
  const pts = nav
    .map((r) => ({ date: r.date, v: r[key] }))
    .filter((p): p is { date: string; v: number } => typeof p.v === "number");
  if (pts.length < 2) return null;
  let hi = pts[0];
  let lo = pts[0];
  for (const p of pts) {
    if (p.v > hi.v) hi = p;
    if (p.v < lo.v) lo = p;
  }
  const first = pts[0].v;
  const last = pts[pts.length - 1].v;
  return {
    first,
    last,
    changePln: last - first,
    changePct: first ? ((last - first) / first) * 100 : 0,
    high: hi.v,
    highOn: hi.date,
    low: lo.v,
    lowOn: lo.date,
  };
}
