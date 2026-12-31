import { describe, expect, it } from "vitest";
import {
  githubRepoFromUrl,
  githubSocialImage,
  isAllowedIconUrl,
  normalizeRepo,
  resolveAppImage,
  ALERT_COVER_HUE,
  coverHue,
  GENERIC_COVER_HUE,
} from "./app-image";
import { categoryMap, type RepoCategory } from "./categories";
import { coverIcon } from "./cover-icon";
import { categoryIcon, CATEGORY_ICONS, GENERIC_CATEGORY_ICON } from "./category-icons";
import { alertTypeIcon, GENERIC_ALERT_ICON } from "./alert-type-icons";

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
    const r = resolveAppImage({ name: "app", category: "new_app", alert: true, url: "https://github.com/a/b", imageUrl: ICON });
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
      alert: false,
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

  it("every built-in alert type keeps its cover hue", () => {
    for (const k of ["warning", "firmware", "patch", "exploit", "dns", "new_app", "release", "video"]) {
      expect(ALERT_COVER_HUE[k]).toBeTypeOf("number");
    }
  });
});

describe("cover hue and icon", () => {
  const map = categoryMap([
    { slug: "store", label: "Store", icon: "store", hue: 42, keywords: [], sort_order: 1, enabled: true },
    { slug: "odd", label: "Odd", icon: "not-in-the-list", hue: 7, keywords: [], sort_order: 2, enabled: false },
  ] satisfies RepoCategory[]);

  it("takes hue and icon from the category, also a disabled one", () => {
    expect(coverHue("store", map)).toBe(42);
    expect(coverIcon("store", map)).toBe(categoryIcon("store"));
    expect(coverHue("odd", map)).toBe(7);
  });

  it("falls back to the generic hue and icon: unknown slug, unknown icon key or no category data", () => {
    expect(coverHue("nope", map)).toBe(GENERIC_COVER_HUE);
    expect(coverIcon("nope", map)).toBe(GENERIC_CATEGORY_ICON);
    expect(coverIcon("odd", map)).toBe(GENERIC_CATEGORY_ICON);
    expect(coverHue("store", null)).toBe(GENERIC_COVER_HUE);
    expect(coverIcon("store", null)).toBe(GENERIC_CATEGORY_ICON);
  });

  it("an alert cover takes the icon of its type, without category data", () => {
    expect(coverHue("warning", null, true)).toBe(ALERT_COVER_HUE.warning);
    expect(coverIcon("guide", null, true, "book-open")).toBe(alertTypeIcon("book-open"));
    expect(coverIcon("video", null, true, "rocket")).toBe(alertTypeIcon("rocket"));
  });

  it("an alert type of the panel gets the generic hue, and an unknown icon the generic one", () => {
    expect(coverHue("guide", null, true)).toBe(GENERIC_COVER_HUE);
    expect(coverHue("toString", null, true)).toBe(GENERIC_COVER_HUE);
    expect(coverIcon("guide", null, true, "not-in-the-list")).toBe(GENERIC_ALERT_ICON);
    expect(coverIcon("guide", null, true)).toBe(GENERIC_ALERT_ICON);
  });

  it("the icon list has the seed icons, unique keys, and resolves each key", () => {
    const keys = CATEGORY_ICONS.map((o) => o.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const k of ["cpu", "bug", "package", "gamepad-2", "rocket", "palette", "network", "terminal", "store"]) expect(keys).toContain(k);
    for (const o of CATEGORY_ICONS) expect(categoryIcon(o.key)).toBe(o.Icon);
    expect(categoryIcon("")).toBe(GENERIC_CATEGORY_ICON);
  });
});
