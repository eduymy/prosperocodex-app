import { describe, expect, it, vi } from "vitest";
import {
  buildRadar,
  buildUnsupported,
  summarizeCategory,
  type MatrixTool,
  firmwarePath,
  formatRange,
  normalizeVersion,
  quickVersions,
  releaseUrl,
  staleWarning,
  statusMessage,
  type FirmwareInfo,
  type RadarEntry,
  type Signal,
} from "./radar";
import { radarResponse } from "./radar-response";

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

const signal = (entry_id: string, published_at: string): Signal => ({
  entry_id,
  repo: "o/r",
  title: "v2",
  source_url: "https://github.com/o/r/releases/tag/v2",
  published_at,
  firmware_min: 1,
  firmware_max: 14,
});

describe("normalizeVersion", () => {
  it("normalizes valid versions", () => {
    expect(normalizeVersion("13.6")).toBe("13.60");
    expect(normalizeVersion("v4.03")).toBe("4.03");
    expect(normalizeVersion(["14", "1.00"])).toBe("14.00");
  });

  it("rejects anything else", () => {
    expect(normalizeVersion("abc")).toBeNull();
    expect(normalizeVersion("13.600")).toBeNull();
    expect(normalizeVersion("")).toBeNull();
    expect(normalizeVersion(undefined)).toBeNull();
  });

  it("builds the canonical path", () => {
    expect(firmwarePath("13.60")).toBe("/firmware/13.60");
  });
});

describe("formatRange", () => {
  it("formats closed and open ranges", () => {
    expect(formatRange(7, 13.6)).toBe("7.00–13.60");
    expect(formatRange(10, null)).toBe("10.00 en adelante");
    expect(formatRange(null, 5.5)).toBe("hasta 5.50");
  });
});

describe("releaseUrl", () => {
  it("encodes the tag", () => {
    expect(releaseUrl("o/r", "v1.0/beta #2")).toBe("https://github.com/o/r/releases/tag/v1.0%2Fbeta%20%232");
  });
});

describe("buildRadar", () => {
  const entries = [
    entry({ id: "pl", name: "Payload", kind: "payload", kind_label: "Payloads", kind_order: 3 }),
    entry({ id: "ex", name: "Exploit", kind: "exploit" }),
    entry({ id: "old", name: "Old", kind: "exploit", state: "patched" }),
    entry({ id: "hen", name: "HEN", kind: "hen", kind_label: "HEN", kind_order: 2, state: "partial", stale: true }),
  ];

  it("groups by category in the database order and keeps patched apart", () => {
    const r = buildRadar("13.60", INFO, entries, []);
    expect(r.status).toBe("ok");
    expect(r.groups.map((g) => [g.label, g.items.map((i) => i.id)])).toEqual([
      ["Exploits", ["ex"]],
      ["HEN", ["hen"]],
      ["Payloads", ["pl"]],
    ]);
    expect(r.patched.map((i) => i.id)).toEqual(["old"]);
    expect(r.latestFirmware).toBe("14.42");
    expect(statusMessage(r)).toBeNull();
  });

  it("keeps only signals of listed tools, newest first", () => {
    const r = buildRadar("13.60", INFO, entries, [
      signal("pl", "2026-12-10T00:00:00Z"),
      signal("other", "2026-12-12T00:00:00Z"),
      signal("ex", "2026-12-14T00:00:00Z"),
    ]);
    expect(r.signals.map((s) => s.entry_id)).toEqual(["ex", "pl"]);
  });

  it("explains a version beyond the latest firmware", () => {
    const r = buildRadar("14.50", INFO, entries, [signal("ex", "2026-12-14T00:00:00Z")]);
    expect(r.status).toBe("beyond_latest");
    expect(r.groups).toEqual([]);
    expect(r.signals).toEqual([]);
    expect(statusMessage(r)).toBe(
      "Ese firmware aún no existe o no está verificado (el último publicado es 14.42).",
    );
  });

  it("explains a version without verified tools", () => {
    const r = buildRadar("14.42", INFO, [entry({ id: "old", state: "patched" })], []);
    expect(r.status).toBe("empty");
    expect(r.patched).toHaveLength(1);
    expect(statusMessage(r)).toBe("Ninguna herramienta verificada funciona en 14.42 a fecha de hoy.");
  });

  it("shows a category the code does not know, ordered by kind_order", () => {
    const r = buildRadar("13.60", INFO, [
      entry({ id: "ex" }),
      entry({ id: "new", kind: "nueva", kind_label: "Nueva", kind_order: 0 }),
    ], []);
    expect(r.groups.map((g) => g.label)).toEqual(["Nueva", "Exploits"]);
  });

  it("does not ask for an exploit when nothing listed needs one", () => {
    const r = buildRadar("6.50", INFO, [entry({ id: "emu", kind: "emulator", kind_label: "Emuladores" })], []);
    expect(r.missingExploit).toBe(false);
    expect(statusMessage(r)).toBeNull();
  });

  it("warns when payloads have no verified exploit", () => {
    const r = buildRadar("6.50", INFO, [entry({ id: "pl", kind: "payload" })], []);
    expect(r.missingExploit).toBe(true);
    expect(statusMessage(r)).toBe(
      "Ningún exploit verificado cubre 6.50: los HEN y payloads de la lista necesitan uno para cargarse.",
    );
  });
});

describe("staleWarning", () => {
  it("mentions the threshold", () => {
    expect(staleWarning(30)).toBe("Dato con más de 30 días: puede estar desfasado.");
  });
});

describe("quickVersions", () => {
  it("lists every bound once, ascending", () => {
    expect(
      quickVersions([
        { firmware_min: 7, firmware_max: 13.6 },
        { firmware_min: 1, firmware_max: 13.6 },
        { firmware_min: 10, firmware_max: null },
        { firmware_min: null, firmware_max: 12 },
      ]),
    ).toEqual(["1.00", "7.00", "10.00", "12.00", "13.60"]);
  });
});

describe("radarResponse", () => {
  const ok = async () => ({
    ok: true as const,
    info: INFO,
    matrix: [],
    entries: [entry({ id: "ex" }), entry({ id: "old", state: "patched" })],
    signals: [],
  });

  it("rejects an invalid version with 400 without querying", async () => {
    const load = vi.fn();
    expect(await radarResponse("abc", load)).toEqual({
      status: 400,
      body: { error: "versión de firmware no válida" },
    });
    expect(load).not.toHaveBeenCalled();
  });

  it("normalizes the version and returns the contract", async () => {
    const load = vi.fn(ok);
    const r = await radarResponse("13.6", load);
    expect(load).toHaveBeenCalledWith("13.60");
    expect(r.status).toBe(200);
    if (r.status !== 200) return;
    expect(r.body.fw).toBe("13.60");
    expect(r.body.latestFirmware).toBe("14.42");
    expect(r.body.items.map((i) => i.id)).toEqual(["ex"]);
    expect(r.body.patched.map((i) => i.id)).toEqual(["old"]);
  });

  it("answers 503 without data", async () => {
    expect((await radarResponse("13.60", async () => ({ ok: false }))).status).toBe(503);
    const noInfo = async () => ({ ok: true as const, info: null, matrix: [], entries: [], signals: [] });
    expect((await radarResponse("13.60", noInfo)).status).toBe(503);
  });
});

const tool = (overrides: Partial<MatrixTool> = {}): MatrixTool => ({
  id: "t", name: "Tool", kind: "hen", kind_label: "HEN", kind_order: 2, repo_full_name: null,
  firmware_min: 3, firmware_max: 7.61, state: "works", source_url: "https://example.com", verified_at: "2026-12-30",
  ...overrides,
});

describe("summarizeCategory (SPEC028 / D2, D3)", () => {
  const item = (name: string, state: RadarEntry["state"] = "works", stale = false) => ({ name, state, stale });

  it("names up to three tools and counts the rest and the warnings", () => {
    expect(summarizeCategory([item("a"), item("b", "partial"), item("c", "works", true), item("d", "partial", true), item("e")])).toEqual({
      count: 5, names: ["a", "b", "c"], more: 2, toConfirm: 2, stale: 2,
    });
  });

  it("has nothing more when all are named", () => {
    expect(summarizeCategory([item("a")])).toEqual({ count: 1, names: ["a"], more: 0, toConfirm: 0, stale: 0 });
  });
});

describe("buildUnsupported (SPEC028 / D11)", () => {
  const matrix = [
    tool({ id: "z", name: "Zeta" }),
    tool({ id: "a", name: "Alfa", firmware_min: null, firmware_max: 4 }),
    tool({ id: "c", name: "Covers", firmware_min: 9, firmware_max: null }),
    tool({ id: "e", name: "Exploit", kind: "exploit", kind_label: "Exploits", kind_order: 1, firmware_max: 4 }),
  ];

  it("lists what does not cover the version, by category order, with its range and source", () => {
    const result = buildUnsupported("10.00", 14.42, matrix);
    expect(result.total).toBe(3);
    expect(result.groups.map((g) => [g.label, g.items.map((t) => [t.name, t.rangeLabel])])).toEqual([
      ["Exploits", [["Exploit", "3.00–4.00"]]],
      ["HEN", [["Alfa", "hasta 4.00"], ["Zeta", "3.00–7.61"]]],
    ]);
    expect(result.groups[0].items[0]).toMatchObject({ source_url: "https://example.com", verified_at: "2026-12-30" });
  });

  it("never counts a patched row as working, and does not show its range", () => {
    const result = buildUnsupported("5.00", 14.42, [tool({ state: "patched" })]);
    expect(result.total).toBe(1);
    expect(result.groups[0].items[0].rangeLabel).toBe("sin versiones confirmadas");
  });

  it("is empty beyond the latest firmware", () => {
    expect(buildUnsupported("15.00", 14.42, matrix)).toEqual({ total: 0, groups: [] });
  });
});
