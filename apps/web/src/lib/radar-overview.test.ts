import { describe, expect, it } from "vitest";
import { buildOverview, type OverviewEntry } from "./radar-overview";

function entry(overrides: Partial<OverviewEntry>): OverviewEntry {
  return { id: "x", name: "X", firmware_min: 1, firmware_max: null, state: "works", verified_at: "2026-12-01", ...overrides };
}

describe("buildOverview", () => {
  it("is empty but valid without entries", () => {
    const o = buildOverview([], 14.42);
    expect(o.rows.map((r) => r.version)).toEqual(["14.42"]);
    expect(o.rows[0]).toMatchObject({ verified: 0, patched: 0 });
    expect(o.maxVerified).toBe(1);
    expect(o.total).toBe(0);
    expect(o.lastVerifiedAt).toBeNull();
  });

  it("counts tools per version, newest first, with range ends inclusive", () => {
    const o = buildOverview(
      [
        entry({ id: "a", firmware_min: 3, firmware_max: 7.61 }),
        entry({ id: "b", firmware_min: 7.61, firmware_max: 9.6, state: "partial" }),
        entry({ id: "c", firmware_min: 9, firmware_max: 13.6, state: "patched" }),
      ],
      13.6,
    );
    expect(o.rows.map((r) => r.version)).toEqual(["13.60", "9.60", "9.00", "7.61", "3.00"]);
    const by = Object.fromEntries(o.rows.map((r) => [r.version, r]));
    expect(by["7.61"]).toMatchObject({ works: 1, partial: 1, patched: 0, verified: 2 });
    expect(by["9.60"]).toMatchObject({ works: 0, partial: 1, patched: 1, verified: 1 });
    expect(by["13.60"]).toMatchObject({ verified: 0, patched: 1 });
    expect(o.maxVerified).toBe(2);
  });

  it("treats a null max as open ended and ignores bounds above the latest", () => {
    const o = buildOverview([entry({ firmware_min: 10 }), entry({ id: "f", firmware_min: 20, firmware_max: 21 })], 14);
    expect(o.rows.map((r) => r.version)).toEqual(["14.00", "10.00"]);
    expect(o.rows[0].verified).toBe(1);
    expect(o.total).toBe(2);
  });

  it("counts a range without minimum in every version up to its maximum", () => {
    const o = buildOverview([entry({ firmware_min: null, firmware_max: 13.6 }), entry({ id: "b", firmware_min: 9 })], 14);
    const by = Object.fromEntries(o.rows.map((r) => [r.version, r.verified]));
    expect(by).toEqual({ "14.00": 1, "13.60": 2, "9.00": 2 });
  });

  it("reports the most recent verification date", () => {
    const o = buildOverview([entry({ verified_at: "2026-11-02" }), entry({ id: "y", verified_at: "2026-12-10" })], 14);
    expect(o.lastVerifiedAt).toBe("2026-12-10");
  });
});
