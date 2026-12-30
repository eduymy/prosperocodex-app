import { describe, expect, it } from "vitest";
import { auditSubject, historyHref, historyParams, summarizeError, tableLabel } from "./activity";

describe("summarizeError", () => {
  it("is empty without an error", () => {
    expect(summarizeError(null)).toBeNull();
    expect(summarizeError("  ")).toBeNull();
  });

  it("keeps a short error as is", () => {
    expect(summarizeError("HTTPError: 500")).toEqual({ summary: "HTTPError: 500", full: null });
  });

  it("cuts a long line and keeps the full text", () => {
    const long = `ValueError: ${"x".repeat(300)}`;
    const result = summarizeError(long);
    expect(result?.summary).toHaveLength(161);
    expect(result?.full).toBe(long);
  });

  it("takes the last line of a traceback", () => {
    const trace = 'Traceback (most recent call last):\n  File "a.py"\nKeyError: \'x\'';
    expect(summarizeError(trace)?.summary).toBe("KeyError: 'x'");
  });
});

describe("auditSubject", () => {
  const entry = (table_name: string, after: Record<string, unknown> | null, before: Record<string, unknown> | null = null) => ({
    table_name,
    row_key: "key-1",
    before,
    after,
  });

  it("names a detected dismissal by its repo, not by its id", () => {
    expect(auditSubject(entry("firmware_detected_dismissals", { id: "key-1", repo_full_name: "owner/repo" }))).toBe("owner/repo");
  });

  it("uses the old row of a delete", () => {
    expect(auditSubject(entry("github_text_queries", null, { query: "ps5 hen" }))).toBe("ps5 hen");
  });

  it("falls back to the key", () => {
    expect(auditSubject(entry("firmware_signal_dismissals", { entry_id: "key-1" }))).toBe("key-1");
    expect(auditSubject(entry("youtube_channels", {}))).toBe("key-1");
    expect(auditSubject(entry("something_new", { name: "x" }))).toBe("key-1");
  });

  it("says nothing for single-row settings", () => {
    expect(auditSubject(entry("score_settings", { id: 1 }))).toBeNull();
  });
});

describe("history parameters", () => {
  it("accepts known tables and pages", () => {
    expect(historyParams({ tabla: "alerts", pagina: "3" })).toEqual({ table: "alerts", page: 3 });
  });

  it("ignores unknown values", () => {
    for (const tabla of ["nope", "toString", "", ["alerts", "alerts"]]) {
      expect(historyParams({ tabla }).table).toBeNull();
    }
    for (const pagina of ["0", "-2", "1.5", "x", "1e20"]) {
      expect(historyParams({ pagina }).page).toBe(1);
    }
  });

  it("builds links that land on the history", () => {
    expect(historyHref(null, 1)).toBe("/admin/actividad#historial");
    expect(historyHref("alerts", 2)).toBe("/admin/actividad?tabla=alerts&pagina=2#historial");
  });

  it("labels tables", () => {
    expect(tableLabel("github_repos")).toBe("Repos seguidos");
    expect(tableLabel("other")).toBe("other");
  });
});

describe("firmware reviews in the history", () => {
  it("has a label and names the entry", () => {
    expect(tableLabel("firmware_reviews")).toBe("Decisiones «Sigue sin soporte» de firmware");
    expect(auditSubject({ table_name: "firmware_reviews", row_key: "etahen", before: null, after: { name: "etaHEN" } })).toBe("etaHEN");
  });
});
