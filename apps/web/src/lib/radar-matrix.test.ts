import { describe, expect, it } from "vitest";
import { buildRadar, type FirmwareInfo, type RadarEntry } from "./radar";
import { buildMatrix, countByState } from "./radar-matrix";

const INFO: FirmwareInfo = {
  latest_firmware: 14.42,
  latest_source_url: "https://example.org/latest",
  latest_verified_at: "2026-12-16",
  stale_after_days: 30,
};

function entry(overrides: Partial<RadarEntry>): RadarEntry {
  return {
    id: "x",
    name: "X",
    kind: "exploit",
    kind_label: "Exploits",
    kind_order: 1,
    latest_release_tag: null,
    latest_release_at: null,
    repo_full_name: null,
    firmware_min: 1,
    firmware_max: 13.6,
    state: "works",
    source_url: "https://example.org",
    verified_at: "2026-12-16",
    notes: null,
    stale: false,
    ...overrides,
  };
}

describe("buildMatrix", () => {
  it("returns null when there is nothing to draw", () => {
    expect(buildMatrix(buildRadar("13.60", INFO, [], []))).toBeNull();
    expect(buildMatrix(buildRadar("15.00", INFO, [entry({})], []))).toBeNull(); // beyond latest
  });

  it("resolves open ranges to the axis end and keeps the flag", () => {
    const radar = buildRadar("13.60", INFO, [entry({ id: "a", firmware_min: 7, firmware_max: null })], []);
    const m = buildMatrix(radar)!;
    expect(m.axisMin).toBe(7);
    expect(m.axisMax).toBe(15);
    expect(m.ticks).toEqual([7, 9, 11, 13, 15]);
    expect(m.rows[0]).toMatchObject({ min: 7, max: 15, openEnded: true, rangeLabel: "7.00 en adelante" });
  });

  it("draws a range without minimum from the start of the axis and covers up to its maximum", () => {
    const up = entry({ id: "u", firmware_min: null, firmware_max: 13.6 });
    const m = buildMatrix(buildRadar("12.00", INFO, [up], []))!;
    expect(m.axisMin).toBe(1);
    expect(m.rows[0]).toMatchObject({ min: 1, max: 13.6, openEnded: false, rangeLabel: "hasta 13.60", coversFw: true });
    expect(buildMatrix(buildRadar("14.00", INFO, [up], []))!.rows[0].coversFw).toBe(false);
  });

  it("orders by state then name and marks coverage of the consulted version", () => {
    const radar = buildRadar(
      "13.60",
      INFO,
      [
        entry({ id: "p", name: "Patched", state: "patched", firmware_min: 10, firmware_max: 12 }),
        entry({ id: "b", name: "Beta", state: "partial" }),
        entry({ id: "a", name: "Alfa" }),
      ],
      [],
    );
    const m = buildMatrix(radar)!;
    expect(m.rows.map((r) => r.id)).toEqual(["a", "b"]);
    expect(m.rows.map((r) => r.coversFw)).toEqual([true, true]);
    expect(m.fwLabel).toBe("13.60");
    expect(m.rows[0].stateLabel).toBe("Funciona");
  });

  it("leaves a patched row out: nothing to draw when it is the only one", () => {
    expect(buildMatrix(buildRadar("11.00", INFO, [entry({ state: "patched" })], []))).toBeNull();
  });

  it("counts by state, without patched rows", () => {
    const radar = buildRadar(
      "13.60",
      INFO,
      [entry({ id: "a" }), entry({ id: "b", state: "partial" }), entry({ id: "c", state: "patched" })],
      [],
    );
    expect(countByState(radar)).toEqual({ works: 1, partial: 1 });
  });
});
