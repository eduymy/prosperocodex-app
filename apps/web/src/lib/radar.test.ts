import { describe, expect, it, vi } from "vitest";
import {
  buildRadar,
  firmwarePath,
  formatRange,
  normalizeVersion,
  quickVersions,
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

describe("buildRadar", () => {
  const entries = [
    entry({ id: "pl", name: "Payload", kind: "payload" }),
    entry({ id: "ex", name: "Exploit", kind: "exploit" }),
    entry({ id: "old", name: "Old", kind: "exploit", state: "patched" }),
    entry({ id: "hen", name: "HEN", kind: "hen", state: "partial", stale: true }),
  ];

  it("groups by kind in exploit, HEN, payload order and keeps patched apart", () => {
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

  it("warns when payloads have no verified exploit", () => {
    const r = buildRadar("6.50", INFO, [entry({ id: "pl", kind: "payload" })], []);
    expect(r.missingExploit).toBe(true);
    expect(statusMessage(r)).toBe(
      "Ningún exploit verificado cubre 6.50: estas herramientas necesitan uno para cargarse.",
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
      ]),
    ).toEqual(["1.00", "7.00", "10.00", "13.60"]);
  });
});

describe("radarResponse", () => {
  const ok = async () => ({
    ok: true as const,
    info: INFO,
    ranges: [],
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
    const noInfo = async () => ({ ok: true as const, info: null, ranges: [], entries: [], signals: [] });
    expect((await radarResponse("13.60", noInfo)).status).toBe(503);
  });
});
