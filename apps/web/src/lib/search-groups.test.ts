import { describe, expect, it } from "vitest";
import { groupResults, isVideoKind, sourceBrand } from "./search-groups";
import type { SearchResult } from "./search";

const r = (source_url: string, score: number, extra: Partial<SearchResult> = {}): SearchResult => ({
  title: source_url,
  snippet: "x",
  source_url,
  source_kind: "github",
  published_at: "2026-01-01T00:00:00Z",
  last_verified_at: "2026-01-01T00:00:00Z",
  firmware_min: null,
  firmware_max: null,
  firmware_source: null,
  status: "active",
  firmware_match: true,
  score,
  ...extra,
});

describe("groupResults", () => {
  it("returns nothing for no results", () => {
    expect(groupResults([])).toEqual([]);
  });

  it("merges fragments of the same document and orders cards by their best fragment", () => {
    const groups = groupResults([r("a", 0.9), r("b", 0.8), r("a", 0.5), r("c", 0.7), r("b", 0.75)]);
    expect(groups.map((g) => g.key)).toEqual(["a", "b", "c"]);
    expect(groups[0].fragments.map((f) => f.score)).toEqual([0.9, 0.5]);
    expect(groups[1].fragments.map((f) => f.score)).toEqual([0.8, 0.75]);
  });

  it("orders fragments by score even when they arrive unordered, and takes the best as representative", () => {
    const [g] = groupResults([r("a", 0.2, { snippet: "low" }), r("a", 0.6, { snippet: "high" })]);
    expect(g.best.snippet).toBe("high");
    expect(g.fragments.map((f) => f.snippet)).toEqual(["high", "low"]);
  });

  it("keeps the order on ties", () => {
    const groups = groupResults([r("a", 0.5), r("b", 0.5)]);
    expect(groups.map((g) => g.key)).toEqual(["a", "b"]);
  });

  it("flags a card as other firmware if any fragment is", () => {
    const [g] = groupResults([r("a", 0.9), r("a", 0.5, { firmware_match: false })]);
    expect(g.firmwareMatch).toBe(false);
    expect(groupResults([r("b", 1)])[0].firmwareMatch).toBe(true);
  });

  it("does not lose any fragment", () => {
    const input = [r("a", 1), r("b", 2), r("a", 3), r("b", 4), r("c", 5)];
    expect(groupResults(input).flatMap((g) => g.fragments)).toHaveLength(input.length);
  });
});

describe("source brand", () => {
  it("maps kinds to brands", () => {
    expect(sourceBrand("github")).toBe("github");
    expect(sourceBrand("youtube")).toBe("youtube");
    expect(sourceBrand("youtube_transcript")).toBe("youtube");
    expect(sourceBrand("manual")).toBe("other");
    expect(isVideoKind("youtube_transcript")).toBe(true);
    expect(isVideoKind("github")).toBe(false);
  });
});
