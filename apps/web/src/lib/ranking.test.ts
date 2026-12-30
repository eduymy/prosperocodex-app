import { describe, expect, it } from "vitest";
import {
  buildRanking,
  categoryTabs,
  formatRelative,
  formatScore,
  formatTrend,
  parseCategory,
  paginate,
  rankingHref,
  type RankingRow,
} from "./ranking";
import type { RepoCategory } from "./categories";

function row(overrides: Partial<RankingRow>): RankingRow {
  return {
    full_name: "o/r",
    html_url: "https://github.com/o/r",
    category: "emulator",
    description: null,
    archived: false,
    stars: 10,
    forks: 0,
    commits_30d: 0,
    latest_release_tag: null,
    latest_release_at: null,
    last_commit_at: null,
    last_synced_at: null,
    score: 50,
    stars_n: 0.5,
    commits_n: 0.5,
    recency_n: 0.5,
    recency_source: "release",
    rank: 1,
    category_rank: 1,
    stars_delta: null,
    ...overrides,
  };
}

const cat = (slug: string, sort_order: number, enabled = true): RepoCategory => ({
  slug,
  label: slug.toUpperCase(),
  icon: "tag",
  hue: 10,
  keywords: [],
  sort_order,
  enabled,
});

describe("categoryTabs", () => {
  const rows = [row({ category: "zeta" }), row({ category: "alpha" }), row({ category: "alpha" })];

  it("uses the enabled categories in the order given, also the ones with no repos", () => {
    const tabs = categoryTabs([cat("store", 1), cat("old", 2, false), cat("hen", 3)], rows);
    expect(tabs).toEqual([
      { slug: "store", label: "STORE" },
      { slug: "hen", label: "HEN" },
    ]);
  });

  it("puts the categories with more repos first, and a tie in the order given", () => {
    const used = [rows[0], rows[0], rows[1]];
    const [most, one] = [rows[0].category, rows[1].category];
    const tabs = categoryTabs([cat("none", 1), cat("empty", 2), cat(one, 3), cat(most, 4)], used);
    expect(tabs.map((t) => t.slug)).toEqual([most, one, "none", "empty"]);
  });

  it("falls back to the slugs present in the rows when the categories failed", () => {
    expect(categoryTabs(null, rows)).toEqual([
      { slug: "alpha", label: "alpha" },
      { slug: "zeta", label: "zeta" },
    ]);
  });
});

describe("parseCategory", () => {
  const valid = ["emulator", "game-manager", "hen", "store"];

  it("returns null when missing or empty", () => {
    expect(parseCategory(undefined, valid)).toBeNull();
    expect(parseCategory(null, valid)).toBeNull();
    expect(parseCategory("", valid)).toBeNull();
  });

  it("accepts known slugs, also from repeated params", () => {
    expect(parseCategory("emulator", valid)).toBe("emulator");
    expect(parseCategory("store", valid)).toBe("store");
    expect(parseCategory(["game-manager", "hen"], valid)).toBe("game-manager");
  });

  it("flags unknown values, including prototype keys and disabled categories", () => {
    expect(parseCategory("xxx", valid)).toBe("invalid");
    expect(parseCategory("Emulator", valid)).toBe("invalid");
    expect(parseCategory("toString", valid)).toBe("invalid");
    expect(parseCategory("tools", valid)).toBe("invalid");
    expect(parseCategory("hen", [])).toBe("invalid");
  });
});

describe("formatRelative", () => {
  const now = new Date("2026-12-15T12:00:00Z");

  it("formats elapsed time in Spanish", () => {
    expect(formatRelative("2026-12-15T11:59:30Z", now)).toBe("hace un momento");
    expect(formatRelative("2026-12-15T11:55:00Z", now)).toBe("hace 5 minutos");
    expect(formatRelative("2026-12-15T10:00:00Z", now)).toBe("hace 2 horas");
    expect(formatRelative("2026-12-14T11:00:00Z", now)).toBe("hace 1 día");
    expect(formatRelative("2026-12-12T12:00:00Z", now)).toBe("hace 3 días");
    expect(formatRelative("2026-10-15T12:00:00Z", now)).toBe("hace 2 meses");
    expect(formatRelative("2024-12-01T12:00:00Z", now)).toBe("hace 2 años");
  });

  it("treats future dates as just now", () => {
    expect(formatRelative("2026-12-15T12:05:00Z", now)).toBe("hace un momento");
  });
});

describe("formatTrend", () => {
  it("hides missing or zero trends", () => {
    expect(formatTrend(null, 7)).toBeNull();
    expect(formatTrend(0, 7)).toBeNull();
  });

  it("formats gains and losses", () => {
    expect(formatTrend(12, 7)).toBe("▲ +12 ★ en 7 días");
    expect(formatTrend(-3, 7)).toBe("▼ −3 ★ en 7 días");
  });
});

describe("formatScore", () => {
  it("uses one decimal with a comma", () => {
    expect(formatScore(99.25)).toBe("99,3");
    expect(formatScore(0)).toBe("0,0");
  });
});

describe("buildRanking", () => {
  const rows = [
    row({ full_name: "a/hen", category: "hen", rank: 2, category_rank: 1, last_synced_at: "2026-12-15T06:00:00Z" }),
    row({ full_name: "b/emu", category: "emulator", rank: 1, category_rank: 1, last_synced_at: "2026-12-15T10:00:00Z" }),
    row({ full_name: "c/emu", category: "emulator", rank: 3, category_rank: 2 }),
    row({ full_name: "d/old", category: "emulator", archived: true, rank: null, category_rank: null, stars: 99 }),
    row({ full_name: "e/old", category: "exploit", archived: true, rank: null, category_rank: null, stars: 500 }),
  ];

  it("orders by global rank and lists archived apart", () => {
    const r = buildRanking(rows, null);
    expect(r.items.map((i) => [i.full_name, i.position])).toEqual([
      ["b/emu", 1],
      ["a/hen", 2],
      ["c/emu", 3],
    ]);
    expect(r.archived.map((i) => i.full_name)).toEqual(["e/old", "d/old"]);
  });

  it("filters by category with its own numbering", () => {
    const r = buildRanking(rows, "emulator");
    expect(r.items.map((i) => [i.full_name, i.position])).toEqual([
      ["b/emu", 1],
      ["c/emu", 2],
    ]);
    expect(r.archived.map((i) => i.full_name)).toEqual(["d/old"]);
  });

  it("reports the latest sync", () => {
    expect(buildRanking(rows, "hen").updatedAt).toBe("2026-12-15T10:00:00Z");
  });

  it("keeps the rows of a category that no longer exists in the unfiltered list", () => {
    const r = buildRanking([row({ full_name: "x/gone", category: "removed-cat" })], null);
    expect(r.items.map((i) => i.category)).toEqual(["removed-cat"]);
  });

  it("handles an empty view", () => {
    expect(buildRanking([], null)).toEqual({ updatedAt: null, items: [], archived: [] });
  });
});

describe("rankingHref", () => {
  it("keeps the category in the URL and drops it for all", () => {
    expect(rankingHref(null)).toBe("/ranking");
    expect(rankingHref("hen")).toBe("/ranking?categoria=hen");
    expect(rankingHref("hen", "/")).toBe("/?categoria=hen");
    expect(rankingHref("a b")).toBe("/ranking?categoria=a%20b");
  });

  it("adds the page only from the second one", () => {
    expect(rankingHref(null, "/ranking", 1)).toBe("/ranking");
    expect(rankingHref(null, "/ranking", 2)).toBe("/ranking?pagina=2");
    expect(rankingHref("hen", "/ranking", 3)).toBe("/ranking?categoria=hen&pagina=3");
  });
});

describe("paginate", () => {
  const items = Array.from({ length: 51 }, (_, i) => i + 1);

  it("cuts pages of 25 and the rest", () => {
    expect(paginate(items, undefined)).toMatchObject({ page: 1, pages: 3, missing: false });
    expect(paginate(items, "2").items).toEqual(items.slice(25, 50));
    expect(paginate(items, ["3"]).items).toEqual([51]);
    expect(paginate(items.slice(0, 50), "2").pages).toBe(2);
  });

  it("falls back to the first page when the asked one does not exist", () => {
    for (const bad of ["4", "0", "-1", "1.5", "abc", "99999999"]) {
      expect(paginate(items, bad)).toMatchObject({ page: 1, missing: true });
    }
  });

  it("has one empty page without items", () => {
    expect(paginate([], undefined)).toEqual({ items: [], page: 1, pages: 1, missing: false });
  });
});
