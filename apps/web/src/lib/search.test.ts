import { describe, expect, it } from "vitest";
import {
  buildSearchResponse,
  buildWarnings,
  firmwareRangeLabel,
  highlightParts,
  makeSnippet,
  normalizeQuery,
  parseSearchParams,
  sourceKindLabel,
  type SearchRow,
} from "./search";

const now = new Date("2026-12-17T12:00:00Z");

const row = (over: Partial<SearchRow> = {}): SearchRow => ({
  chunk_id: "c1",
  document_id: "d1",
  content: "kstuff works on 10.01",
  title: "ps5-payload/kstuff",
  source_url: "https://github.com/ps5-payload-dev/kstuff",
  source_kind: "github",
  published_at: "2026-12-01T00:00:00Z",
  last_verified_at: "2026-12-16T00:00:00Z",
  firmware_min: 4.03,
  firmware_max: 10.01,
  firmware_source: "heuristic",
  status: "active",
  firmware_match: true,
  score: 0.5,
  ...over,
});

describe("parseSearchParams", () => {
  it("accepts a valid query and defaults", () => {
    expect(parseSearchParams("  kstuff   10.01 ", null)).toEqual({
      ok: true,
      value: { q: "kstuff 10.01", fw: null, limit: 10 },
    });
  });

  it("parses firmware and limit", () => {
    expect(parseSearchParams("kstuff", "10.1", "25")).toEqual({
      ok: true,
      value: { q: "kstuff", fw: 10.1, limit: 25 },
    });
  });

  it("treats an empty firmware as no firmware", () => {
    const r = parseSearchParams("kstuff", "  ");
    expect(r.ok && r.value.fw).toBeNull();
  });

  it.each([[undefined], [null], [""], ["a"], [" a "]])("rejects a short query %j", (q) => {
    const r = parseSearchParams(q, null);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/al menos 2/);
  });

  it("rejects a long query", () => {
    const r = parseSearchParams("x".repeat(201), null);
    expect(r.ok).toBe(false);
  });

  it("accepts exactly 200 characters", () => {
    expect(parseSearchParams("x".repeat(200), null).ok).toBe(true);
  });

  it("rejects an invalid firmware", () => {
    const r = parseSearchParams("kstuff", "abc");
    expect(r).toEqual({ ok: false, error: "Firmware no válido. Usa el formato 13.60." });
  });

  it.each([["0"], ["51"], ["-1"], ["1.5"], ["abc"]])("rejects limit %s", (limit) => {
    expect(parseSearchParams("kstuff", null, limit).ok).toBe(false);
  });

  it.each([["1"], ["50"]])("accepts limit %s", (limit) => {
    expect(parseSearchParams("kstuff", null, limit).ok).toBe(true);
  });
});

describe("normalizeQuery", () => {
  it("lowercases and collapses spaces", () => {
    expect(normalizeQuery("  KStuff   10.01 ")).toBe("kstuff 10.01");
  });
});

describe("firmwareRangeLabel", () => {
  it("covers every shape", () => {
    expect(firmwareRangeLabel(null, null)).toBe("no depende del firmware");
    expect(firmwareRangeLabel("13.60", null)).toBe("13.60 en adelante");
    expect(firmwareRangeLabel("4.03", "10.01")).toBe("de 4.03 a 10.01");
    expect(firmwareRangeLabel("10.01", "10.01")).toBe("solo 10.01");
    expect(firmwareRangeLabel(null, "7.61")).toBe("hasta 7.61");
  });
});

describe("buildWarnings", () => {
  const opts = { staleDays: 180, degraded: false, now };

  it("has no warnings for a fresh, matching result", () => {
    expect(buildWarnings([row()], opts)).toEqual([]);
  });

  it("warns when the best source is older than the threshold", () => {
    const w = buildWarnings([row({ published_at: "2026-01-01T00:00:00Z" })], opts);
    expect(w.map((x) => x.kind)).toEqual(["stale"]);
    expect(w[0].message).toMatch(/350 días/);
  });

  it("does not warn at exactly the threshold", () => {
    const published = new Date(now.getTime() - 180 * 86_400_000).toISOString();
    expect(buildWarnings([row({ published_at: published })], opts)).toEqual([]);
  });

  it("only looks at the best (first) source for staleness", () => {
    const rows = [row(), row({ published_at: "2025-01-01T00:00:00Z" })];
    expect(buildWarnings(rows, opts)).toEqual([]);
  });

  it("warns when some result is for another firmware", () => {
    const w = buildWarnings([row(), row({ firmware_match: false })], opts);
    expect(w.map((x) => x.kind)).toEqual(["other_firmware"]);
  });

  it("warns when degraded, first", () => {
    const w = buildWarnings([row({ firmware_match: false })], { ...opts, degraded: true });
    expect(w.map((x) => x.kind)).toEqual(["degraded", "other_firmware"]);
  });

  it("has no stale warning without results", () => {
    expect(buildWarnings([], opts)).toEqual([]);
  });
});

describe("makeSnippet", () => {
  it("returns short content whole, with collapsed whitespace", () => {
    expect(makeSnippet("a\n\n  b   c", "zz")).toBe("a b c");
  });

  it("centres a long text around the first match", () => {
    const content = `${"lorem ipsum ".repeat(60)}kstuff is here ${"dolor sit ".repeat(60)}`;
    const snippet = makeSnippet(content, "KStuff");
    expect(snippet.toLowerCase()).toContain("kstuff");
    expect(snippet.length).toBeLessThanOrEqual(290);
    expect(snippet.startsWith("…")).toBe(true);
    expect(snippet.endsWith("…")).toBe(true);
  });

  it("starts from the beginning when nothing matches", () => {
    const snippet = makeSnippet("word ".repeat(200), "zzzz");
    expect(snippet.startsWith("word")).toBe(true);
    expect(snippet.endsWith("…")).toBe(true);
  });
});

describe("highlightParts", () => {
  it("flags the matching terms, case-insensitively", () => {
    expect(highlightParts("Run KStuff on 10.01", "kstuff 10.01")).toEqual([
      { text: "Run ", match: false },
      { text: "KStuff", match: true },
      { text: " on ", match: false },
      { text: "10.01", match: true },
    ]);
  });

  it("escapes regex characters in the query", () => {
    expect(() => highlightParts("a (b) c", "(b) [")).not.toThrow();
  });

  it("returns the text whole when the query has no usable terms", () => {
    expect(highlightParts("hello", "a")).toEqual([{ text: "hello", match: false }]);
  });
});

describe("buildSearchResponse", () => {
  it("follows the contract with two-decimal firmware", () => {
    const body = buildSearchResponse({
      params: { q: "kstuff", fw: 10.1, limit: 10 },
      rows: [row({ firmware_min: 4.3, firmware_max: null })],
      degraded: false,
      staleDays: 180,
      now,
    });
    expect(body.query).toBe("kstuff");
    expect(body.firmware).toBe("10.10");
    expect(body.degraded).toBe(false);
    expect(body.warnings).toEqual([]);
    expect(body.results).toHaveLength(1);
    expect(body.results[0]).toMatchObject({
      title: "ps5-payload/kstuff",
      source_url: "https://github.com/ps5-payload-dev/kstuff",
      source_kind: "github",
      firmware_min: "4.30",
      firmware_max: null,
      firmware_source: "heuristic",
      status: "active",
      firmware_match: true,
      score: 0.5,
    });
    expect(body.results[0]).not.toHaveProperty("content");
  });

  it("has a null firmware when none was given", () => {
    const body = buildSearchResponse({
      params: { q: "kstuff", fw: null, limit: 10 },
      rows: [],
      degraded: true,
      staleDays: 180,
      now,
    });
    expect(body.firmware).toBeNull();
    expect(body.results).toEqual([]);
    expect(body.warnings.map((w) => w.kind)).toEqual(["degraded"]);
  });
});

describe("sourceKindLabel", () => {
  it("labels every source kind, including video transcripts (SPEC008)", () => {
    expect(sourceKindLabel("github")).toBe("GitHub");
    expect(sourceKindLabel("youtube_transcript")).toBe("YouTube · transcripción");
    expect(sourceKindLabel("unknown")).toBe("unknown");
  });
});
