import { describe, expect, it } from "vitest";
import { formatTime, groupActiveAlerts } from "./active-alerts";

// Wednesday 30 December 2026, 18:00 in Madrid (UTC+1).
const NOW = new Date("2026-12-30T17:00:00Z");
const alert = (key: string, published_at: string, hidden = false) => ({ dedupe_key: key, published_at, hidden });

describe("groupActiveAlerts", () => {
  it("cuts the days at midnight in Madrid, not in UTC", () => {
    const days = groupActiveAlerts([alert("a", "2026-12-29T23:30:00Z"), alert("b", "2026-12-29T22:30:00Z")], NOW);
    expect(days.map((d) => [d.key, d.title, d.alerts.map((a) => a.dedupe_key)])).toEqual([
      ["2026-12-30", "Hoy", ["a"]],
      ["2026-12-29", "Ayer", ["b"]],
    ]);
  });

  it("orders days and alerts from newest to oldest, and opens only today", () => {
    const days = groupActiveAlerts(
      [alert("old", "2026-12-27T08:00:00Z"), alert("early", "2026-12-30T07:00:00Z"), alert("late", "2026-12-30T09:00:00Z")],
      NOW,
    );
    expect(days.map((d) => d.alerts.map((a) => a.dedupe_key))).toEqual([["late", "early"], ["old"]]);
    expect(days.map((d) => d.open)).toEqual([true, false]);
    expect(days[1].title).toBe("Domingo 27 de diciembre de 2026");
  });

  it("opens the latest day when there is nothing today", () => {
    const days = groupActiveAlerts([alert("a", "2026-12-26T10:00:00Z"), alert("b", "2026-12-28T10:00:00Z")], NOW);
    expect(days.map((d) => [d.key, d.open])).toEqual([
      ["2026-12-28", true],
      ["2026-12-26", false],
    ]);
  });

  it("also opens the day of the alert in focus", () => {
    const rows = [alert("a", "2026-12-30T10:00:00Z"), alert("b", "2026-12-29T10:00:00Z"), alert("c", "2026-12-28T10:00:00Z")];
    expect(groupActiveAlerts(rows, NOW, "c").map((d) => d.open)).toEqual([true, false, true]);
    expect(groupActiveAlerts(rows, NOW, "gone").map((d) => d.open)).toEqual([true, false, false]);
  });

  it("counts the alerts and the hidden ones of each day", () => {
    const days = groupActiveAlerts(
      [alert("a", "2026-12-30T10:00:00Z", true), alert("b", "2026-12-30T11:00:00Z"), alert("c", "2026-12-29T10:00:00Z", true)],
      NOW,
    );
    expect(days.map((d) => d.summary)).toEqual(["2 alertas · 1 oculta", "1 alerta · 1 oculta"]);
    expect(groupActiveAlerts([alert("a", "2026-12-30T10:00:00Z")], NOW)[0].summary).toBe("1 alerta · 0 ocultas");
  });

  it("lists every alert once", () => {
    const rows = Array.from({ length: 150 }, (_, i) => alert(`k${i}`, new Date(NOW.getTime() - i * 3_600_000).toISOString()));
    const listed = groupActiveAlerts([...rows, rows[3], rows[80]], NOW).flatMap((d) => d.alerts.map((a) => a.dedupe_key));
    expect(listed).toEqual(rows.map((a) => a.dedupe_key));
  });

  it("puts a date ahead of now under today, and has no days without alerts", () => {
    expect(groupActiveAlerts([alert("a", "2027-01-02T10:00:00Z")], NOW)[0].title).toBe("Hoy");
    expect(groupActiveAlerts([], NOW)).toEqual([]);
  });

  it("shows the time in Madrid", () => {
    expect(formatTime("2026-12-29T23:05:00Z")).toBe("00:05");
  });
});
