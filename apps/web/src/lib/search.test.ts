import { describe, expect, it } from "vitest";
import {
  buildSearchResponse,
  buildWarnings,
  firmwareRangeLabel,
  formatTimestamp,
  videoUrlAt,
  highlightParts,
  makeSnippet,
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
  start_seconds: null,
  ...over,
});

describe("parseSearchParams", () => {
  it("accepts a valid query and defaults", () => {
    expect(parseSearchParams("\0kstuff\u0007", null)).toMatchObject({ ok: true, value: { q: "kstuff" } });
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
  const opts = { staleDays: 180, now };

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

describe("highlightParts (SPEC009 / T10b)", () => {
  const marked = (text: string, q: string) => highlightParts(text, q).filter((p) => p.match).map((p) => p.text);

  it("skips stopwords and never matches inside a word", () => {
    expect(marked("Today: how to enjoy it en la PS5", "how to en la")).toEqual([]);
    expect(marked("akstuff kstuff", "kstuff")).toEqual(["kstuff"]);
    expect(marked("psn ps", "ps")).toEqual(["ps"]);
  });

  it("matches the start of a word, ignoring accents and capitals", () => {
    expect(marked("Jailbreaks and INSTALACIÓN", "jailbreak instalacion")).toEqual(["Jailbreak", "INSTALACIÓN"]);
    expect(marked("versión", "VERSION")).toEqual(["versión"]);
  });

  it("matches versions whole", () => {
    expect(marked("19.00 9.001 1.9.00 v9.00 9.00.", "9.00?")).toEqual(["9.00", "9.00"]);
  });

  it("does not center the snippet on a stopword, and cuts the cleaned text", () => {
    const content = `how to ${"word ".repeat(200)}**kstuff** here ${"tail ".repeat(100)}`;
    const snippet = makeSnippet(content, "how to kstuff");
    expect(snippet).toContain("kstuff here");
    expect(snippet).not.toContain("*");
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
      staleDays: 180,
      now,
    });
    expect(body.firmware).toBeNull();
    expect(body.results).toEqual([]);
    expect(body.warnings).toEqual([]);
    expect(body.degraded).toBe(false);
    expect(body.corrected_query).toBeNull();
  });
});

describe("corrected_query (SPEC009)", () => {
  it("reports the corrected text and cuts the snippet around it", () => {
    const content = `${"word ".repeat(200)}kstuff here ${"tail ".repeat(100)}`;
    const body = buildSearchResponse({
      params: { q: "kstuf", fw: null, limit: 10 },
      rows: [row({ content, corrected_query: "kstuff" })],
      staleDays: 180,
      now,
    });
    expect(body.query).toBe("kstuf");
    expect(body.corrected_query).toBe("kstuff");
    expect(body.results[0].snippet).toContain("kstuff here");
  });
});

describe("videoUrlAt (SPEC008)", () => {
  const watch = "https://www.youtube.com/watch?v=abcdefghijk";
  it("builds the link at the second, keeping the id", () => {
    expect(videoUrlAt(watch, 754)).toBe("https://www.youtube.com/watch?v=abcdefghijk&t=754s");
    expect(videoUrlAt(watch, 0)).toBe("https://www.youtube.com/watch?v=abcdefghijk&t=0s");
  });
  it("drops a previous t and other parameters", () => {
    expect(videoUrlAt("https://www.youtube.com/watch?v=abcdefghijk&t=5s&list=x", 30)).toBe(
      "https://www.youtube.com/watch?v=abcdefghijk&t=30s",
    );
    expect(videoUrlAt("https://m.youtube.com/watch?t=9&v=abcdefghijk", 30)).toBe(
      "https://www.youtube.com/watch?v=abcdefghijk&t=30s",
    );
  });
  it("accepts youtu.be", () => {
    expect(videoUrlAt("https://youtu.be/abcdefghijk?t=3", 12)).toBe("https://www.youtube.com/watch?v=abcdefghijk&t=12s");
  });
  it("is null without seconds or without a valid YouTube video", () => {
    expect(videoUrlAt(watch, null)).toBeNull();
    expect(videoUrlAt(watch, undefined)).toBeNull();
    expect(videoUrlAt(watch, -1)).toBeNull();
    expect(videoUrlAt(watch, Number.NaN)).toBeNull();
    expect(videoUrlAt("https://github.com/x/y", 10)).toBeNull();
    expect(videoUrlAt("https://www.youtube.com/watch?v=short", 10)).toBeNull();
    expect(videoUrlAt("https://www.youtube.com/channel/abc", 10)).toBeNull();
    expect(videoUrlAt("https://evil.com/watch?v=abcdefghijk", 10)).toBeNull();
    expect(videoUrlAt("not a url", 10)).toBeNull();
  });
});

describe("formatTimestamp", () => {
  it("formats mm:ss and h:mm:ss", () => {
    expect(formatTimestamp(0)).toBe("0:00");
    expect(formatTimestamp(754)).toBe("12:34");
    expect(formatTimestamp(3599)).toBe("59:59");
    expect(formatTimestamp(3600)).toBe("1:00:00");
    expect(formatTimestamp(3723)).toBe("1:02:03");
  });
});

describe("buildSearchResponse with transcripts (SPEC008)", () => {
  it("adds start_seconds and url_at without exposing the content", () => {
    const body = buildSearchResponse({
      params: { q: "kstuff", fw: null, limit: 10 },
      rows: [
        row({ source_kind: "youtube_transcript", source_url: "https://www.youtube.com/watch?v=abcdefghijk", start_seconds: 90 }),
        row(),
      ],
      staleDays: 180,
      now,
    });
    expect(body.results[0]).toMatchObject({
      start_seconds: 90,
      url_at: "https://www.youtube.com/watch?v=abcdefghijk&t=90s",
    });
    expect(body.results[1]).toMatchObject({ start_seconds: null, url_at: null });
  });
});

describe("sourceKindLabel", () => {
  it("labels every source kind, including video transcripts (SPEC008)", () => {
    expect(sourceKindLabel("github")).toBe("GitHub");
    expect(sourceKindLabel("youtube_transcript")).toBe("YouTube · transcripción");
    expect(sourceKindLabel("unknown")).toBe("unknown");
  });
});
