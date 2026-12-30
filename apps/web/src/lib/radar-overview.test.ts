import { describe, expect, it } from "vitest";
import { inRange } from "./firmware";
import { buildUnsupported, buildRadar, type MatrixTool, type RadarEntry } from "./radar";
import { buildOverview, buildTiers, type Overview, type OverviewEntry } from "./radar-overview";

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

/** Verified tools per version in production on 30-12-2026, newest first; 38 tools in the matrix. */
const REAL: [string, number][] = [
  ["14.42", 13], ["14.23", 15], ["14.00", 16], ["13.60", 30], ["13.40", 28], ["12.00", 28],
  ["11.60", 28], ["10.01", 27], ["9.00", 26], ["7.00", 24], ["6.02", 23], ["6.00", 22],
  ["4.03", 22], ["4.00", 19], ["3.00", 18], ["2.70", 16], ["2.00", 15], ["1.00", 14],
];
const TOTAL = 38;

function overviewOf(counts: [string, number][], total = TOTAL): Overview {
  return {
    rows: counts.map(([version, verified]) => ({ version, works: verified, partial: 0, patched: 0, verified })),
    maxVerified: Math.max(1, ...counts.map(([, n]) => n)),
    total,
    lastVerifiedAt: "2026-12-30",
  };
}

describe("buildTiers", () => {
  const real = overviewOf(REAL);
  const open = (o: Overview, fw: string | null) => buildTiers(o, fw).filter((t) => t.open).map((t) => t.id);
  const marked = (o: Overview, fw: string | null) => buildTiers(o, fw).flatMap((t) => (t.marked ? [t.marked] : []));

  it("groups the real versions in six tiers with their interval and the common scale", () => {
    const tiers = buildTiers(real, null);
    expect(tiers.map((t) => [t.label, t.countLabel])).toEqual([
      ["14.x", "13–16"],
      ["13.x", "28–30"],
      ["10.x–12.x", "27–28"],
      ["7.x–9.x", "24–26"],
      ["4.x–6.x", "19–23"],
      ["1.x–3.x", "14–18"],
    ]);
    expect(tiers[0]).toMatchObject({ minVerified: 13, maxVerified: 16 });
    expect(new Set(tiers.map((t) => t.scale))).toEqual(new Set([TOTAL]));
    // CA2: the same versions, counts and order as the rows of the overview.
    expect(tiers.flatMap((t) => t.rows)).toEqual(real.rows);
  });

  it("places the limits of every tier", () => {
    const versions = ["13.00", "12.99", "10.00", "9.99", "7.00", "6.99", "4.00", "3.99", "1.00"];
    const tiers = buildTiers(overviewOf(versions.map((v) => [v, 1])), null);
    expect(tiers.map((t) => [t.id, t.rows.map((r) => r.version)])).toEqual([
      ["13", ["13.00"]],
      ["10-12", ["12.99", "10.00"]],
      ["7-9", ["9.99", "7.00"]],
      ["4-6", ["6.99", "4.00"]],
      ["1-3", ["3.99", "1.00"]],
    ]);
  });

  it("shows one figure for a tier of one version or without variation, and drops empty tiers", () => {
    const tiers = buildTiers(overviewOf([["14.00", 28], ["5.00", 3], ["4.00", 3]]), null);
    expect(tiers.map((t) => [t.id, t.countLabel])).toEqual([["14", "28"], ["4-6", "3"]]);
  });

  it("gives a new major version its own tier, open by default", () => {
    const o = overviewOf([["15.00", 2], ...REAL]);
    expect(buildTiers(o, null)).toHaveLength(7);
    expect(buildTiers(o, null)[0]).toMatchObject({ id: "15", label: "15.x", countLabel: "2", open: true });
  });

  it("opens the tier of the latest firmware without a query, marking nothing", () => {
    expect(open(real, null)).toEqual(["14"]);
    expect(marked(real, null)).toEqual([]);
  });

  it("opens the tier of the consulted version and marks it", () => {
    expect(open(real, "9.00")).toEqual(["7-9"]);
    expect(marked(real, "9.00")).toEqual(["9.00"]);
  });

  it("opens the tier without marking when the version is not listed", () => {
    expect(open(real, "8.00")).toEqual(["7-9"]);
    expect(marked(real, "8.00")).toEqual([]);
    expect(open(real, "14.99")).toEqual(["14"]);
  });

  it("opens the tier of the latest firmware when the consulted version has no tier", () => {
    expect(open(real, "15.00")).toEqual(["14"]);
    expect(marked(real, "15.00")).toEqual([]);
    expect(open(overviewOf([["14.00", 2], ["9.00", 1]]), "5.00")).toEqual(["14"]);
  });
});

/**
 * A matrix of 38 tools that gives the real counts: the counts rise up to 13.60 and fall after it, so each
 * "layer" i covers one run of versions. The rest only reach versions that are not listed.
 */
const syntheticMatrix: MatrixTool[] = Array.from({ length: TOTAL }, (_, i) => {
  const covered = REAL.filter(([, n]) => n > i).map(([v]) => Number(v));
  return {
    id: `t${i}`,
    name: `Tool ${String(i).padStart(2, "0")}`,
    kind: i % 2 ? "hen" : "payload",
    kind_label: i % 2 ? "HEN" : "Payloads",
    kind_order: i % 2 ? 1 : 2,
    repo_full_name: null,
    firmware_min: covered.length ? Math.min(...covered) : 20,
    firmware_max: covered.length ? Math.max(...covered) : null,
    state: "works",
    source_url: "https://example.com/source",
    verified_at: "2026-12-30",
  };
});

describe("verified plus unsupported (SPEC028 / CA9)", () => {
  const info = { latest_firmware: 14.42, latest_source_url: "https://example.com", latest_verified_at: "2026-12-30", stale_after_days: 90 };

  it.each(REAL)("adds up to the matrix in %s", (version, verified) => {
    const covering = syntheticMatrix.filter((t) => inRange(Number(version), t.firmware_min, t.firmware_max));
    const radar = buildRadar(version, info, covering.map<RadarEntry>((t) => ({
      ...t, notes: null, stale: false, latest_release_tag: null, latest_release_at: null,
    })), []);
    const listed = radar.groups.flatMap((g) => g.items);
    const unsupported = buildUnsupported(version, info.latest_firmware, syntheticMatrix);
    expect(listed).toHaveLength(verified);
    expect(unsupported.total).toBe(TOTAL - verified);
    expect(listed.length + unsupported.total).toBe(TOTAL);
    const ids = [...listed, ...unsupported.groups.flatMap((g) => g.items)].map((t) => t.id);
    expect(new Set(ids).size).toBe(TOTAL);
    expect(buildOverview(syntheticMatrix, info.latest_firmware).total).toBe(TOTAL);
  });
});
