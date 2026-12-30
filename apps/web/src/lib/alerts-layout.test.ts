import { describe, expect, it } from "vitest";
import { cardSpans, youtubeThumbnail, youtubeVideoId } from "./alerts-layout";

describe("cardSpans", () => {
  it("has two large cards and rows of three", () => {
    expect(cardSpans(8)).toEqual([6, 6, 4, 4, 4, 4, 4, 4]);
    expect(cardSpans(5)).toEqual([6, 6, 4, 4, 4]);
  });
  it("leaves no holes in the 12 columns from two cards on", () => {
    for (let n = 2; n <= 8; n++) {
      let used = 0;
      for (const span of cardSpans(n)) {
        expect(used + span).toBeLessThanOrEqual(12);
        used = (used + span) % 12;
      }
      expect(used).toBe(0);
    }
  });
  it("handles none and one", () => {
    expect(cardSpans(0)).toEqual([]);
    expect(cardSpans(1)).toEqual([6]);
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
