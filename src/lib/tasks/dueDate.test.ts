import { describe, expect, it } from "vitest";
import { dayFromDueAt, dueAtFromDay, editedDueAt } from "./dueDate";

describe("termin zadania", () => {
  it("mija z końcem dnia w Warszawie, zimą i latem", () => {
    expect(dueAtFromDay("2026-12-24")).toBe("2026-12-24T22:59:00.000Z");
    expect(dueAtFromDay("2026-07-01")).toBe("2026-07-01T21:59:00.000Z");
  });

  it("liczy właściwie w dni zmiany czasu", () => {
    expect(dueAtFromDay("2026-03-29")).toBe("2026-03-29T21:59:00.000Z");
    expect(dueAtFromDay("2026-10-25")).toBe("2026-10-25T22:59:00.000Z");
  });

  it("puste albo błędne pole to brak terminu", () => {
    expect(dueAtFromDay("")).toBeNull();
    expect(dueAtFromDay("24.12.2026")).toBeNull();
    expect(dueAtFromDay("2026-13-45")).toBeNull();
  });

  it("wraca do pola jako ten sam dzień", () => {
    for (const day of ["2026-12-24", "2026-07-01", "2026-03-29", "2026-10-25"]) {
      expect(dayFromDueAt(dueAtFromDay(day))).toBe(day);
    }
    expect(dayFromDueAt(null)).toBe("");
  });

  it("edycja bez zmiany dnia zachowuje godzinę ustawioną przez agenta", () => {
    const agent = "2026-12-24T09:30:00.000Z";
    expect(editedDueAt("2026-12-24", agent)).toBe(agent);
    expect(editedDueAt("2026-12-25", agent)).toBe("2026-12-25T22:59:00.000Z");
    expect(editedDueAt("", agent)).toBeNull();
    expect(editedDueAt("", null)).toBeNull();
  });
});
