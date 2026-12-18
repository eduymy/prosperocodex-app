import { describe, expect, it } from "vitest";
import { bentoLayout, cardImageLayout, featuredFlags, packSpans, youtubeThumbnail, youtubeVideoId } from "./alerts-layout";

describe("featuredFlags", () => {
  it("features the scores close to the best one", () => {
    expect(featuredFlags([1, 0.8, 0.69, 0.1])).toEqual([true, true, false, false]);
  });
  it("handles empty lists and all-zero scores", () => {
    expect(featuredFlags([])).toEqual([]);
    expect(featuredFlags([0, 0])).toEqual([false, false]);
  });
});

describe("packSpans", () => {
  const rows = (spans: number[], cols: number) => spans.reduce((a, b) => a + b, 0) % cols;
  it("leaves no holes", () => {
    for (const wanted of [[2, 2, 1, 1, 1], [2, 1, 1, 1, 1], [1, 2, 1], [2], [1], [2, 2, 2], [1, 1, 1], [2, 1, 2, 1, 1]]) {
      const spans = packSpans(wanted, 4);
      expect(rows(spans, 4)).toBe(0);
      expect(Math.min(...spans)).toBeGreaterThanOrEqual(1);
      expect(Math.max(...spans)).toBeLessThanOrEqual(4);
    }
  });
  it("stretches the previous item when one does not fit", () => {
    expect(packSpans([2, 1, 2], 4)).toEqual([2, 2, 4]);
  });
  it("fills the last row", () => {
    expect(packSpans([1, 1, 1], 2)).toEqual([1, 1, 2]);
    expect(packSpans([2], 4)).toEqual([4]);
  });
  it("keeps full rows as they are", () => {
    expect(packSpans([2, 2, 1, 1, 1, 1], 4)).toEqual([2, 2, 1, 1, 1, 1]);
  });
});

describe("bentoLayout", () => {
  it("gives featured cards two of four columns on lg and one of two on md", () => {
    const l = bentoLayout([1, 0.9, 0.2, 0.1, 0.1]);
    expect(l.map((i) => i.featured)).toEqual([true, true, false, false, false]);
    expect(l.map((i) => i.lg)).toEqual([2, 2, 1, 1, 2]);
    expect(l.map((i) => i.md)).toEqual([1, 1, 1, 1, 2]);
  });
  it("a single alert takes the full row", () => {
    expect(bentoLayout([0.4])).toEqual([{ featured: true, md: 2, lg: 4 }]);
  });
});

describe("youtubeVideoId", () => {
  it("reads watch URLs and youtu.be", () => {
    expect(youtubeVideoId("https://www.youtube.com/watch?v=NOTjra0NFkw")).toBe("NOTjra0NFkw");
    expect(youtubeVideoId("https://youtube.com/watch?v=BSfFmJwNXcs&t=3")).toBe("BSfFmJwNXcs");
    expect(youtubeVideoId("https://youtu.be/x30YIexYhtQ")).toBe("x30YIexYhtQ");
  });
  it("rejects anything else", () => {
    expect(youtubeVideoId("https://github.com/a/b")).toBeNull();
    expect(youtubeVideoId("https://www.youtube.com/watch?v=short")).toBeNull();
    expect(youtubeVideoId("https://evil.com/?v=NOTjra0NFkw")).toBeNull();
    expect(youtubeVideoId("not a url")).toBeNull();
  });
});

describe("youtubeThumbnail", () => {
  it("points to i.ytimg.com", () => {
    expect(youtubeThumbnail("NOTjra0NFkw")).toBe("https://i.ytimg.com/vi/NOTjra0NFkw/mqdefault.jpg");
  });
});

describe("cardImageLayout", () => {
  it("puts icons, covers and photos on top, and beside the text only in wide cards", () => {
    for (const kind of ["icon", "generated", "video", "social"] as const) {
      expect(cardImageLayout(kind, false).rowFrom).toBe("wide");
    }
  });
  it("puts wide images on top with a fixed ratio, and beside the text only in wide cards", () => {
    expect(cardImageLayout("video", false)).toEqual({ rowFrom: "wide", aspect: "16 / 9" });
    expect(cardImageLayout("social", false)).toEqual({ rowFrom: "wide", aspect: "2 / 1", aspectWide: "3 / 1" });
  });
  it("uses a short ratio for icons and the cover on top", () => {
    expect(cardImageLayout("icon", false).aspect).toBe("5 / 2");
    expect(cardImageLayout("generated", false).aspect).toBe("21 / 9");
  });
  it("always uses the side column in compact mode, whatever the image", () => {
    for (const kind of ["video", "icon", "social", "generated"] as const) {
      expect(cardImageLayout(kind, true).rowFrom).toBe("always");
    }
  });
});
