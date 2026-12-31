import { describe, expect, it } from "vitest";
import { buildAlerts, type AlertRow } from "./alerts";
import { buildAlertsView, groupAlerts } from "./alerts-groups";
import { alertSummary, cleanDescription, DESCRIPTION_LIMIT, unitSummary } from "./alerts-summary";

const NOW = new Date("2026-12-31T12:00:00Z");

const row = (title: string, over: Partial<AlertRow> = {}): AlertRow => ({
  type: "release",
  label: "Nueva versión",
  origin: "github",
  title,
  source_name: "o/r",
  source_url: `https://github.com/o/r/releases/tag/${title}`,
  published_at: "2026-12-31T10:00:00Z",
  expires_at: "2027-01-07T00:00:00Z",
  alert_score: 1,
  firmware_min: null,
  firmware_max: null,
  ...over,
});

const one = (over: Partial<AlertRow>) => alertSummary(buildAlerts([row("Tool v1.0", over)])[0]);

describe("alertSummary (CA4)", () => {
  it("prefers the sentence of the view (manual or automatic) to the original description", () => {
    expect(one({ summary: "Escrita a mano.", summary_origin: "manual", description: "Original." })).toBe("Escrita a mano.");
    expect(one({ summary: "Automática.", summary_origin: "ai", description: "Original." })).toBe("Automática.");
    expect(one({ summary: null, description: "Original description." })).toBe("Original description.");
    expect(one({ summary: null, description: null })).toBeNull();
    expect(one({})).toBeNull();
  });
});

describe("cleanDescription", () => {
  it.each([
    ["A **payload** loader\n\nfor `PS5`.", "A payload loader for PS5."],
    ['<p align="center">FTP <b>server</b> &amp; more</p>', "FTP server & more"],
    ["A [kernel patcher](https://example.com/x) for PS5", "A kernel patcher for PS5"],
    ["Homebrew store. https://store.example.com/get?id=1", "Homebrew store."],
    ["Save manager (www.example.org) for PS5", "Save manager for PS5"],
    ["File browser, see https://example.net.", "File browser, see."],
    ["Join us: discord.gg/abc123", "Join us"],
    ["Backup tool from example.com, runs elfldr.elf and install.sh on FW 7.61", "Backup tool from, runs elfldr.elf and install.sh on FW 7.61"],
    ["<img src=x onerror=alert(1)><script>window.x=1</script> Safe text", "Safe text"],
    ["Files at ftp://files.example.org/x for PS5", "Files at for PS5"],
    ["Port of agar.io for PS5", "Port of agar.io for PS5"],
    ["Uses socket.io and Node.js, see README.me", "Uses socket.io and Node.js, see README.me"],
    ["Loader by someone.io/tool for PS5", "Loader by for PS5"],
  ])("leaves %j as plain text without addresses", (input, expected) => {
    expect(cleanDescription(input, "Tool")).toBe(expected);
  });

  it.each([null, "", "   ", "https://example.com", "![badge](https://img.shields.io/x.svg)", "---", "Tool v1.0", "tool: V1.0!"])(
    "says nothing for %j",
    (input) => {
      expect(cleanDescription(input, "Tool v1.0")).toBeNull();
    },
  );

  it.each(["Descargar juegos gratis PKG", "Download **games** here", "Cliente de Real-Debrid", "Piratería fácil", "Mirror: https://dlpsgame.com/x"])(
    "does not show %j, which the job would discard",
    (input) => {
      expect(cleanDescription(input, "Tool")).toBeNull();
    },
  );

  it("keeps the text of a language without spaces up to the limit", () => {
    const text = cleanDescription(`PS5 ${"游".repeat(180)}`, "x")!;
    expect(text).toBe(`PS5 ${"游".repeat(135)}…`);
    expect(cleanDescription(`a${"😀".repeat(200)}`, "x")).toBe(`a${"😀".repeat(138)}…`);
  });

  it("cuts by whole words within the limit, with an ellipsis", () => {
    const text = cleanDescription(`${"palabra ".repeat(16)}final, ${"más ".repeat(20)}`, "x")!;
    expect(text).toBe(`${"palabra ".repeat(16)}final, más…`);
    expect(text.length).toBeLessThanOrEqual(DESCRIPTION_LIMIT);
    expect(cleanDescription(`${"a".repeat(130)} bbbbbbb, cccc`, "x")).toBe(`${"a".repeat(130)} bbbbbbb…`);
    expect(cleanDescription("a".repeat(200), "x")).toBe(`${"a".repeat(139)}…`);
    expect(cleanDescription("a".repeat(DESCRIPTION_LIMIT), "x")).toBe("a".repeat(DESCRIPTION_LIMIT));
  });
});

describe("sentences of a page", () => {
  it("has one per group of releases, taken from whichever release carries it", () => {
    const alerts = buildAlerts([
      row("v2", { published_at: "2026-12-31T11:00:00Z", description: "Original." }),
      row("v1", { summary: "Un cargador.", summary_origin: "ai", description: "Original." }),
    ]);
    const [unit] = groupAlerts(alerts, NOW);
    expect(unit.kind).toBe("releases");
    expect(unitSummary(unit)).toBe("Un cargador.");
  });

  it("says they are automatic only when one in view is (D6)", () => {
    const alerts = buildAlerts([
      row("a", { summary: "Automática.", summary_origin: "ai" }),
      row("b", { type: "video", origin: "youtube", summary: "A mano.", summary_origin: "manual" }),
    ]);
    expect(buildAlertsView(alerts, null, NOW, []).aiSummaries).toBe(true);
    expect(buildAlertsView(alerts, "video", NOW, []).aiSummaries).toBe(false);
  });
});
