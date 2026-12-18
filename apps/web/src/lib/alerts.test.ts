import { describe, expect, it, vi } from "vitest";
import {
  alertFirmware,
  buildAlerts,
  emptyMessage,
  formatAge,
  isStale,
  parseAlertType,
  presentTypes,
  type AlertRow,
} from "./alerts";
import { alertsResponse } from "./alerts-response";

const NOW = new Date("2026-12-16T12:00:00Z");

const row = (title: string, type: AlertRow["type"], score: number | string, hoursAgo = 1): AlertRow => ({
  type,
  label: type.toUpperCase(),
  origin: "youtube",
  title,
  source_name: "Canal",
  source_url: `https://www.youtube.com/watch?v=${title}`,
  published_at: new Date(NOW.getTime() - hoursAgo * 3600_000).toISOString(),
  expires_at: "2026-12-23T00:00:00Z",
  alert_score: score,
  firmware_min: null,
  firmware_max: null,
  image_url: null,
});

describe("formatAge", () => {
  it.each([
    ["2026-12-16T11:59:40Z", "hace un momento"],
    ["2026-12-16T11:59:00Z", "hace 1 minuto"],
    ["2026-12-16T11:15:00Z", "hace 45 minutos"],
    ["2026-12-16T11:00:00Z", "hace 1 hora"],
    ["2026-12-16T09:00:00Z", "hace 3 horas"],
    ["2026-12-15T11:00:00Z", "hace 1 día"],
    ["2026-12-13T12:00:00Z", "hace 3 días"],
    ["2026-12-16T13:00:00Z", "hace un momento"], // clock skew
  ])("%s → %s", (date, expected) => {
    expect(formatAge(date, NOW)).toBe(expected);
  });
});

describe("buildAlerts", () => {
  it("orders by alertScore (numeric strings too) and filters by type", () => {
    const rows = [row("a", "video", "0.5"), row("b", "warning", 1.48), row("c", "exploit", "0.66")];
    expect(buildAlerts(rows).map((a) => a.title)).toEqual(["b", "c", "a"]);
    expect(buildAlerts(rows, "exploit").map((a) => a.title)).toEqual(["c"]);
    expect(buildAlerts(rows)[0]).toMatchObject({ source: "Canal", alertScore: 1.48, firmwareMin: null });
  });

  it("carries the catalog icon as imageUrl (null when missing)", () => {
    const icon = "https://raw.githubusercontent.com/o/r/main/icon.png";
    const rows = [{ ...row("a", "new_app", 2), image_url: icon }, row("b", "video", 1), { ...row("c", "video", 0.5), image_url: undefined }];
    expect(buildAlerts(rows).map((a) => a.imageUrl)).toEqual([icon, null, null]);
  });

  it("breaks ties with the newest alert", () => {
    const rows = [row("old", "release", 1, 5), row("new", "release", 1, 1)];
    expect(buildAlerts(rows).map((a) => a.title)).toEqual(["new", "old"]);
  });

  it("lists the present types in canonical order", () => {
    const alerts = buildAlerts([row("a", "video", 1), row("b", "warning", 1)]);
    expect(presentTypes(alerts)).toEqual([
      { type: "warning", label: "WARNING" },
      { type: "video", label: "VIDEO" },
    ]);
  });
});

describe("parseAlertType", () => {
  it.each([
    [undefined, null],
    ["", null],
    ["new_app", "new_app"],
    [["patch", "x"], "patch"],
    ["foo", "invalid"],
    ["NEW_APP", "invalid"],
  ])("%j → %j", (param, expected) => {
    expect(parseAlertType(param as string | string[] | undefined)).toBe(expected);
  });
});

describe("isStale", () => {
  it("warns without a run or when the last run is older than 3 h", () => {
    expect(isStale(null, NOW)).toBe(true);
    expect(isStale("2026-12-16T08:59:00Z", NOW)).toBe(true);
    expect(isStale("2026-12-16T09:30:00Z", NOW)).toBe(false);
  });
});

describe("alertFirmware and messages", () => {
  it("formats ranges and links the highest version", () => {
    expect(alertFirmware({ firmwareMin: 14.42, firmwareMax: 14.42 })).toEqual({
      text: "14.42",
      href: "/firmware/14.42",
    });
    expect(alertFirmware({ firmwareMin: 4.03, firmwareMax: 13.6 })).toEqual({
      text: "4.03–13.60",
      href: "/firmware/13.60",
    });
    expect(alertFirmware({ firmwareMin: 9, firmwareMax: null })?.text).toBe("9.00 en adelante");
    expect(alertFirmware({ firmwareMin: null, firmwareMax: null })).toBeNull();
    expect(emptyMessage(7)).toBe("Sin alertas en los últimos 7 días.");
  });
});

describe("alertsResponse", () => {
  const data = { ok: true as const, rows: [row("a", "video", 1), row("b", "new_app", 2)], ttlDays: 7, lastBuildAt: "2026-12-16T11:17:00Z" };

  it("rejects an unknown type with 400 without querying", async () => {
    const load = vi.fn();
    expect(await alertsResponse("foo", load, NOW)).toEqual({ status: 400, body: { error: "tipo de alerta no válido" } });
    expect(load).not.toHaveBeenCalled();
  });

  it("returns the RF13 contract, filtered by type", async () => {
    const res = await alertsResponse("new_app", async () => data, NOW);
    expect(res.status).toBe(200);
    if (res.status !== 200) return;
    expect(res.body.generatedAt).toBe(NOW.toISOString());
    expect(res.body.lastBuildAt).toBe("2026-12-16T11:17:00Z");
    expect(res.body.items).toHaveLength(1);
    expect(Object.keys(res.body.items[0]).sort()).toEqual(
      ["alertScore", "expiresAt", "firmwareMax", "firmwareMin", "label", "origin", "publishedAt", "source", "title", "type", "url"].sort(),
    );
  });

  it("returns 503 when the data cannot be read", async () => {
    expect((await alertsResponse(null, async () => ({ ok: false }), NOW)).status).toBe(503);
  });
});
