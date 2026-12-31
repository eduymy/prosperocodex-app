import { describe, expect, it } from "vitest";
import {
  alertFirmware,
  buildAlerts,
  emptyMessage,
  enabledTypes,
  formatAge,
  parseAlertType,
  presentTypes,
  type AlertRow,
  type AlertTypeRow,
} from "./alerts";
import { alertsResponse } from "./alerts-response";

const NOW = new Date("2026-12-16T12:00:00Z");

const type = (key: string, priority: number, over: Partial<AlertTypeRow> = {}): AlertTypeRow => ({
  type: key,
  label: key.toUpperCase(),
  priority,
  weight: 1,
  icon: "tag",
  tone: "neutral",
  enabled: true,
  ...over,
});
const TYPES = [type("warning", 1), type("patch", 3), type("new_app", 9), type("video", 11)];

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

  it("carries the icon and tone of the type (null when missing)", () => {
    const [own, none] = buildAlerts([{ ...row("a", "guide", 2), icon: "book-open", tone: "success" }, row("b", "video", 1)]);
    expect(own).toMatchObject({ type: "guide", icon: "book-open", tone: "success" });
    expect(none).toMatchObject({ icon: null, tone: null });
  });
});

describe("alert types (SPEC033)", () => {
  it("orders by priority, then the heaviest, then the key, without the disabled ones", () => {
    const sorted = enabledTypes([
      type("zeta", 2, { weight: "1.00" }),
      type("off", 1, { enabled: false }),
      type("video", 3),
      type("beta", 2, { weight: 1.5 }),
      type("alpha", 2, { weight: 1 }),
      type("guide", 1),
    ]);
    expect(sorted.map((t) => t.type)).toEqual(["guide", "beta", "alpha", "zeta", "video"]);
  });

  it("lists only the types with alerts, in the order of the types, including one created in the panel", () => {
    const types = enabledTypes([type("video", 11), type("guide", 4, { icon: "book-open", tone: "success" }), type("dns", 7)]);
    const present = presentTypes(buildAlerts([row("a", "video", 1), row("b", "guide", 1)]), types);
    expect(present.map((t) => [t.type, t.label, t.icon, t.tone])).toEqual([
      ["guide", "GUIDE", "book-open", "success"],
      ["video", "VIDEO", "tag", "neutral"],
    ]);
  });
});

describe("parseAlertType", () => {
  const types = enabledTypes([...TYPES, type("guide", 4), type("games", 5, { enabled: false })]);

  it.each([
    [undefined, null],
    ["", null],
    ["new_app", "new_app"],
    ["guide", "guide"], // enabled, with or without alerts
    [["patch", "x"], "patch"],
    ["games", "invalid"], // disabled
    ["exploit", "invalid"], // deleted or never created
    ["foo", "invalid"],
    ["NEW_APP", "invalid"],
  ])("%j → %j", (param, expected) => {
    expect(parseAlertType(param as string | string[] | undefined, types)).toBe(expected);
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
  const data = {
    ok: true as const,
    rows: [
      { ...row("a", "video", 1), icon: "circle-play", tone: "neutral" },
      { ...row("b", "new_app", 2), summary: "Una app.", summary_origin: "ai" as const, description: "An app." },
    ],
    types: enabledTypes([...TYPES, type("guide", 4), type("games", 5, { enabled: false })]),
    ttlDays: 7,
    lastBuildAt: "2026-12-16T11:17:00Z",
  };

  it.each(["foo", "games"])("rejects the unknown or disabled type %s with 400", async (param) => {
    expect(await alertsResponse(param, async () => data, NOW)).toEqual({ status: 400, body: { error: "tipo de alerta no válido" } });
  });

  it("accepts an enabled type without alerts", async () => {
    expect(await alertsResponse("guide", async () => data, NOW)).toMatchObject({ status: 200, body: { items: [] } });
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

  it.each([null, "video", "foo"])("returns 503, never 400, when the data cannot be read (type %j)", async (param) => {
    expect((await alertsResponse(param, async () => ({ ok: false }), NOW)).status).toBe(503);
  });
});
