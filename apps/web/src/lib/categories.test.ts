import { describe, expect, it } from "vitest";
import { activeCategories, activeSlugs, categoryLabel, categoryMap, selectorOptions, sortCategories, type RepoCategory } from "./categories";

const c = (slug: string, sort_order: number, enabled = true, label = slug.toUpperCase()): RepoCategory => ({
  slug,
  label,
  icon: "cpu",
  hue: 10,
  keywords: [],
  sort_order,
  enabled,
});
const ALL = [c("tools", 80), c("hen", 10), c("old", 5, false, "Vieja"), c("store", 90)];

describe("categories helpers", () => {
  it("sorts by sort_order then slug", () => {
    expect(sortCategories([c("b", 1), c("a", 1), c("z", 0)]).map((x) => x.slug)).toEqual(["z", "a", "b"]);
  });
  it("keeps only enabled categories for selectors", () => {
    expect(activeCategories(ALL).map((x) => x.slug)).toEqual(["tools", "hen", "store"]);
    expect(activeSlugs(ALL)).toEqual(["tools", "hen", "store"]);
  });
  it("labels an unknown slug with the slug itself", () => {
    const map = categoryMap(ALL);
    expect(categoryLabel(map, "hen")).toBe("HEN");
    expect(categoryLabel(map, "old")).toBe("Vieja");
    expect(categoryLabel(map, "ghost")).toBe("ghost");
  });
  it("adds a disabled current category to the selector (D6)", () => {
    const sorted = sortCategories(ALL);
    expect(selectorOptions(sorted).map((o) => o.slug)).toEqual(["hen", "tools", "store"]);
    expect(selectorOptions(sorted, "hen")).toHaveLength(3);
    expect(selectorOptions(sorted, "old").at(-1)).toEqual({ slug: "old", label: "Vieja (desactivada)", disabled: true });
    expect(selectorOptions(sorted, "ghost").at(-1)).toEqual({ slug: "ghost", label: "ghost", disabled: true });
    expect(selectorOptions(sorted, null)).toHaveLength(3);
  });
});
