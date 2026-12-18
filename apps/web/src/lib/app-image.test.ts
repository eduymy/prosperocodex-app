import { describe, expect, it } from "vitest";
import {
  githubRepoFromUrl,
  githubSocialImage,
  isAllowedIconUrl,
  normalizeRepo,
  resolveAppImage,
  COVER_HUE,
} from "./app-image";
import { CATEGORIES } from "./ranking";
import { ALERT_TYPES } from "./alerts";

const ICON = "https://raw.githubusercontent.com/owner/repo/main/icon.png";

describe("resolveAppImage", () => {
  it("uses the YouTube thumbnail for a video, even with an icon and a repo", () => {
    const r = resolveAppImage({
      name: "v",
      category: "video",
      url: "https://www.youtube.com/watch?v=abcdefghijk",
      imageUrl: ICON,
      repo: "a/b",
    });
    expect(r).toMatchObject({ kind: "video", src: "https://i.ytimg.com/vi/abcdefghijk/mqdefault.jpg", width: 320, height: 180 });
  });

  it("then the catalog icon", () => {
    const r = resolveAppImage({ name: "app", category: "new_app", url: "https://github.com/a/b", imageUrl: ICON });
    expect(r).toMatchObject({ kind: "icon", src: ICON, width: 128, height: 128 });
  });

  it("revalidates the icon host and falls through to the social image", () => {
    for (const bad of [
      "http://raw.githubusercontent.com/a/b/c.png",
      "https://evil.example/raw.githubusercontent.com/x.png",
      "https://raw.githubusercontent.com.evil.example/x.png",
      "javascript:alert(1)",
      "",
    ]) {
      const r = resolveAppImage({ name: "app", category: "hen", url: "https://github.com/a/b", imageUrl: bad });
      expect(r.kind).toBe("social");
    }
  });

  it("uses the GitHub social image from the repo field or the URL", () => {
    expect(resolveAppImage({ name: "n", category: "hen", repo: "ps5/app" })).toMatchObject({
      kind: "social",
      src: "https://opengraph.githubassets.com/1/ps5/app",
      width: 1200,
      height: 600,
    });
    expect(resolveAppImage({ name: "n", category: "hen", url: "https://github.com/ps5/app/releases/tag/v1" })).toMatchObject({
      kind: "social",
      src: githubSocialImage("ps5/app"),
    });
  });

  it("generates a cover when there is nothing", () => {
    expect(resolveAppImage({ name: "Tool", category: "tools", url: "https://example.com/x" })).toEqual({
      kind: "generated",
      category: "tools",
      name: "Tool",
    });
    expect(resolveAppImage({ name: "Tool", category: "tools" }).kind).toBe("generated");
  });

  it("a youtube link that is not a watch URL does not count as video", () => {
    expect(resolveAppImage({ name: "c", category: "video", url: "https://www.youtube.com/@channel" }).kind).toBe("generated");
  });
});

describe("helpers", () => {
  it("accepts only https raw.githubusercontent.com icons", () => {
    expect(isAllowedIconUrl(ICON)).toBe(true);
    expect(isAllowedIconUrl(null)).toBe(false);
    expect(isAllowedIconUrl("https://raw.githubusercontent.com/")).toBe(false);
  });

  it("extracts owner/repo only from github.com", () => {
    expect(githubRepoFromUrl("https://github.com/a/b")).toBe("a/b");
    expect(githubRepoFromUrl("https://www.github.com/a/b.git")).toBe("a/b");
    expect(githubRepoFromUrl("https://github.com/a")).toBeNull();
    expect(githubRepoFromUrl("https://github.com/orgs/x/people")).toBeNull();
    expect(githubRepoFromUrl("https://gitlab.com/a/b")).toBeNull();
    expect(githubRepoFromUrl("not a url")).toBeNull();
  });

  it("normalizes repos", () => {
    expect(normalizeRepo("a/b")).toBe("a/b");
    expect(normalizeRepo("a/b/c")).toBeNull();
    expect(normalizeRepo("a")).toBeNull();
    expect(normalizeRepo("a/../b")).toBeNull();
    expect(normalizeRepo(null)).toBeNull();
  });

  it("every category and alert type has a cover hue", () => {
    for (const k of [...CATEGORIES, ...ALERT_TYPES]) expect(COVER_HUE[k]).toBeTypeOf("number");
  });
});
