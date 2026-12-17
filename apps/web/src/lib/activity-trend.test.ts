import { describe, expect, it } from "vitest";
import { buildTrend, buildTrends, dailySeries, describeTrend, type SnapshotRow } from "./activity-trend";

const NOW = new Date("2026-12-17T12:00:00Z");
const snap = (day: string, stars: number | null, commits = 10, hour = "06", name = "a/b"): SnapshotRow => ({
  full_name: name,
  captured_at: `2026-12-${day}T${hour}:00:00Z`,
  stars,
  commits_30d: commits,
});

describe("dailySeries", () => {
  it("keeps the latest sample of each UTC day, oldest first", () => {
    const series = dailySeries(
      [
        { captured_at: "2026-12-16T18:00:00Z", value: 12 },
        { captured_at: "2026-12-16T06:00:00Z", value: 10 },
        { captured_at: "2026-12-15T06:00:00Z", value: 9 },
      ],
      new Date("2026-12-10T00:00:00Z"),
    );
    expect(series).toEqual([
      { day: "2026-12-15", value: 9 },
      { day: "2026-12-16", value: 12 },
    ]);
  });

  it("drops nulls and samples before the window", () => {
    const series = dailySeries(
      [
        { captured_at: "2026-12-01T06:00:00Z", value: 1 },
        { captured_at: "2026-12-16T06:00:00Z", value: null },
        { captured_at: "2026-12-17T06:00:00Z", value: 5 },
      ],
      new Date("2026-12-10T00:00:00Z"),
    );
    expect(series).toEqual([{ day: "2026-12-17", value: 5 }]);
  });
});

describe("buildTrend", () => {
  it("uses stars when they change and describes the movement", () => {
    const t = buildTrend([snap("11", 120), snap("14", 128), snap("16", 134)], 7, NOW)!;
    expect(t.metric).toBe("stars");
    expect(t.direction).toBe("up");
    expect([t.start, t.end]).toEqual([120, 134]);
    expect(t.text).toBe("Estrellas en 7 días: de 120 a 134, subiendo");
  });

  it("reports falling stars", () => {
    const t = buildTrend([snap("12", 1500), snap("16", 1490)], 7, NOW)!;
    expect(t.direction).toBe("down");
    expect(t.text).toBe("Estrellas en 7 días: de 1500 a 1490, bajando");
  });

  it("falls back to 30-day commits when stars are flat", () => {
    const t = buildTrend([snap("12", 50, 4), snap("16", 50, 9)], 7, NOW)!;
    expect(t.metric).toBe("commits");
    expect(t.text).toBe("Commits en 30 días, a lo largo de 7 días: de 4 a 9, subiendo");
  });

  it("keeps stars as 'sin cambios' when nothing moves", () => {
    const t = buildTrend([snap("12", 50, 4), snap("16", 50, 4)], 7, NOW)!;
    expect(t.metric).toBe("stars");
    expect(t.direction).toBe("flat");
    expect(t.text).toBe("Estrellas en 7 días: de 50 a 50, sin cambios");
  });

  it("returns null with fewer than two days of data", () => {
    expect(buildTrend([snap("16", 10), snap("16", 11, 10, "18")], 7, NOW)).toBeNull();
    expect(buildTrend([], 7, NOW)).toBeNull();
  });

  it("ignores snapshots older than the window", () => {
    expect(buildTrend([snap("01", 10), snap("16", 20)], 7, NOW)).toBeNull();
  });
});

describe("buildTrends", () => {
  it("groups by repo and omits repos without enough data", () => {
    const trends = buildTrends(
      [snap("12", 1, 1, "06", "a/one"), snap("16", 3, 1, "06", "a/one"), snap("16", 9, 1, "06", "a/two")],
      7,
      NOW,
    );
    expect(Object.keys(trends)).toEqual(["a/one"]);
  });
});

describe("describeTrend", () => {
  it("formats numbers with the Spanish locale", () => {
    expect(describeTrend("stars", 1000, 1000, 14)).toBe("Estrellas en 14 días: de 1000 a 1000, sin cambios");
  });
});
