import { describe, expect, it } from "vitest";
import { groupResults, isVideoKind, releaseRepo, sourceBrand } from "./search-groups";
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
  start_seconds: null,
  url_at: null,
  channel_id: null,
  channel_name: null,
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

  describe("a video and its transcript (SPEC009 / CA9, CA13)", () => {
    const url = "https://www.youtube.com/watch?v=abcdefghijk";
    const video = (score: number) => r(url, score, { source_kind: "youtube" });
    const part = (score: number, start_seconds: number) => r(url, score, { source_kind: "youtube_transcript", start_seconds });

    it("are one card: the description first, then the fragments by minute", () => {
      const groups = groupResults([part(0.9, 1290), video(0.5), part(0.7, 754)]);
      expect(groups).toHaveLength(1);
      expect(groups[0].best.start_seconds).toBe(1290);
      expect(groups[0].fragments.map((f) => f.start_seconds)).toEqual([null, 754, 1290]);
    });

    it("work with only one of the two", () => {
      expect(groupResults([video(0.5)])[0].fragments).toHaveLength(1);
      expect(groupResults([part(0.9, 120), part(0.8, 60)])[0].fragments.map((f) => f.start_seconds)).toEqual([60, 120]);
    });

    it("keeps the order between cards by their best fragment", () => {
      const groups = groupResults([part(0.9, 500), r("a", 0.8), part(0.1, 10), r("b", 0.95)]);
      expect(groups.map((g) => g.key)).toEqual(["b", url, "a"]);
    });

    it("counts sources as search_sources does: releases of a repo, README and video", () => {
      const repo = "https://github.com/o/r";
      const groups = groupResults([
        r(`${repo}/releases/tag/v1`, 0.9),
        r(`${repo}/releases/tag/v2`, 0.8),
        r(repo, 0.7),
        video(0.6),
        part(0.5, 5),
      ]);
      expect(groups).toHaveLength(3);
    });
  });

  it("does not lose any fragment", () => {
    const input = [r("a", 1), r("b", 2), r("a", 3), r("b", 4), r("c", 5)];
    expect(groupResults(input).flatMap((g) => g.fragments)).toHaveLength(input.length);
  });
});

describe("groupResults: releases per repo (kstuff)", () => {
  const base = "https://github.com/EchoStretch/kstuff";
  const rel = (tag: string, score: number, published_at: string, extra: Partial<SearchResult> = {}) =>
    r(`${base}/releases/tag/${tag}`, score, { title: `kstuff ${tag}`, published_at, ...extra });
  const input = () => [
    rel("v1.6.0", 0.5, "2026-03-01T00:00:00Z", { firmware_min: "7.00", firmware_max: "9.60", firmware_match: false }),
    r(base, 0.9, { title: "kstuff README" }),
    rel("v1.7.0", 0.4, "2026-06-01T00:00:00Z", { firmware_min: "7.00", firmware_max: "10.01", firmware_match: false }),
    rel("v1.5.0", 0.6, "2026-01-01T00:00:00Z", { firmware_min: "3.00", firmware_max: "7.61", firmware_match: true }),
    rel("v1.7.0", 0.3, "2026-06-01T00:00:00Z", { firmware_match: false }),
    r("https://github.com/other/tool/releases/tag/v1", 0.7, { title: "tool v1", published_at: "2026-05-01T00:00:00Z" }),
    r("https://www.youtube.com/watch?v=abcdefghijk", 0.2, {
      source_kind: "youtube_transcript",
      start_seconds: 30,
      url_at: "https://www.youtube.com/watch?v=abcdefghijk&t=30s",
      published_at: "2026-04-01T00:00:00Z",
    }),
  ];

  it("deduces the repo only from GitHub release URLs", () => {
    expect(releaseRepo({ source_kind: "github", source_url: `${base}/releases/tag/v1` })).toBe("echostretch/kstuff");
    expect(releaseRepo({ source_kind: "github", source_url: base })).toBeNull();
    expect(releaseRepo({ source_kind: "youtube", source_url: `${base}/releases/tag/v1` })).toBeNull();
  });

  it("without matching firmware: one card with the newest release, the rest as older_releases, README apart", () => {
    const groups = groupResults(input().map((x) => ({ ...x, firmware_match: true })));
    const card = groups.find((g) => g.key === "echostretch/kstuff#releases")!;
    expect(card.best.title).toBe("kstuff v1.7.0");
    expect(card.fragments).toHaveLength(2);
    expect(card.older_releases!.map((o) => o.title)).toEqual(["kstuff v1.6.0", "kstuff v1.5.0"]);
    expect(card.older_releases![0]).toEqual({
      title: "kstuff v1.6.0",
      url: `${base}/releases/tag/v1.6.0`,
      published_at: "2026-03-01T00:00:00Z",
      firmware_min: "7.00",
      firmware_max: "9.60",
    });
    expect(groups.find((g) => g.key === base)!.older_releases).toBeUndefined();
    expect(groups).toHaveLength(4); // releases card, README, other repo, video
  });

  it("with firmware: the newest release valid for it is the main one", () => {
    const card = groupResults(input()).find((g) => g.key === "echostretch/kstuff#releases")!;
    expect(card.best.title).toBe("kstuff v1.5.0");
    expect(card.firmwareMatch).toBe(true);
    expect(card.older_releases!.map((o) => o.title)).toEqual(["kstuff v1.7.0", "kstuff v1.6.0"]);
  });

  it("with firmware and no valid release: the newest one", () => {
    const none = input().map((x) => ({ ...x, firmware_match: false }));
    const card = groupResults(none).find((g) => g.key === "echostretch/kstuff#releases")!;
    expect(card.best.title).toBe("kstuff v1.7.0");
    expect(card.firmwareMatch).toBe(false);
  });

  it("a single release stays a plain card without older_releases", () => {
    const g = groupResults(input()).find((x) => x.best.source_url.startsWith("https://github.com/other/"))!;
    expect(g.key).toBe("https://github.com/other/tool/releases/tag/v1");
    expect(g.older_releases).toBeUndefined();
  });

  it("orders by relevance by default (a release card uses its best release score)", () => {
    const titles = groupResults(input()).map((g) => g.best.title);
    expect(titles).toEqual(["kstuff README", "tool v1", "kstuff v1.5.0", expect.stringContaining("youtube")]);
    expect(groupResults(input(), { order: "relevancia" }).map((g) => g.best.title)).toEqual(titles);
  });

  it("orders by date, using the main release's date for a release card", () => {
    const groups = groupResults(input(), { order: "fecha" });
    // tool 2026-05-01, transcript 2026-04-01, then a tie on 2026-01-01 (README, kstuff v1.5.0): keeps relevance order
    expect(groups.map((g) => g.best.title)).toEqual(["tool v1", expect.stringContaining("youtube"), "kstuff README", "kstuff v1.5.0"]);
    const published = groups.map((g) => Date.parse(g.best.published_at));
    expect([...published].sort((a, b) => b - a)).toEqual(published);
  });

  it("keeps the video card and does not lose fragments", () => {
    const groups = groupResults(input());
    expect(groups.some((g) => g.best.source_kind === "youtube_transcript")).toBe(true);
    // Fragments of the other releases are summarised in older_releases; the card keeps the main release's fragments.
    expect(groups.flatMap((g) => g.fragments)).toHaveLength(4);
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
