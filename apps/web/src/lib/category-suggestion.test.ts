import { describe, expect, it } from "vitest";
import { parseCategoryMatch, preselectedSlug, suggestionText } from "./category-suggestion";

describe("category suggestion", () => {
  const row = { slug: "store", keyword: "ps5 store", in_name: true };
  it("parses the single row of category_match", () => {
    expect(parseCategoryMatch([row])).toEqual(row);
    expect(parseCategoryMatch([{ slug: "emulator", keyword: "emulator", in_name: false }])?.in_name).toBe(false);
  });
  it("treats empty or malformed responses as no suggestion", () => {
    expect(parseCategoryMatch([])).toBeNull();
    expect(parseCategoryMatch(null)).toBeNull();
    expect(parseCategoryMatch([{ slug: "", keyword: "x" }])).toBeNull();
    expect(parseCategoryMatch([{ slug: "hen" }])).toBeNull();
  });
  it("formats the reason text", () => {
    expect(suggestionText(parseCategoryMatch([row]))).toBe("Sugerida por «ps5 store»");
    expect(suggestionText(null)).toBeNull();
  });
  it("preselects only offered categories", () => {
    expect(preselectedSlug(row, ["hen", "store"])).toBe("store");
    expect(preselectedSlug(row, ["hen"])).toBe("");
    expect(preselectedSlug(null, ["hen"])).toBe("");
  });
});
