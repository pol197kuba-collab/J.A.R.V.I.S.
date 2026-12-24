// Termin zadania w formularzu to sam dzień, a w bazie moment (due_at). Termin
// „na 24 grudnia” mija z końcem tego dnia w Polsce, więc zadanie jest po
// terminie dopiero od północy, a nie od rana.
import { warsawDate, warsawOffsetHours } from "@/lib/format/warsaw";

/** Dzień z pola daty (YYYY-MM-DD) → 23:59 tego dnia w Warszawie; pusty → null. */
export function dueAtFromDay(day: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const evening = new Date(`${day}T21:00:00Z`);
  if (Number.isNaN(evening.getTime())) return null;
  const hourUtc = 23 - warsawOffsetHours(evening);
  return `${day}T${hourUtc}:59:00.000Z`;
}

/** Moment terminu → dzień do pola daty; brak terminu → pusty napis. */
export function dayFromDueAt(dueAt: string | null): string {
  if (!dueAt) return "";
  const at = new Date(dueAt);
  return Number.isNaN(at.getTime()) ? "" : warsawDate(at);
}

/**
 * Termin po edycji. Nietknięty dzień zostawia zapisany moment, bo agent mógł
 * ustawić konkretną godzinę, której formularz nie pokazuje.
 */
export function editedDueAt(day: string, previous: string | null): string | null {
  return day === dayFromDueAt(previous) ? previous : dueAtFromDay(day);
}
