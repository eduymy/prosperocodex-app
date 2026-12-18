import { describe, expect, it } from "vitest";
import { fallbackText, scoreWeights, toPercent, type ScoreSettings } from "./score-explainer";

const settings: ScoreSettings = {
  w_stars: 0.3,
  w_commits: 0.4,
  w_recency: 0.3,
  recency_half_life_days: 30,
  fallback_factor: 0.5,
  trend_window_days: 7,
};

describe("scoreWeights", () => {
  it("reads the three weights as percentages, in formula order", () => {
    const w = scoreWeights(settings);
    expect(w.map((x) => [x.key, x.percent])).toEqual([
      ["stars", 30],
      ["commits", 40],
      ["recency", 30],
    ]);
    expect(w.reduce((sum, x) => sum + x.percent, 0)).toBe(100);
  });

  it("mentions the half-life of the recency from the settings", () => {
    expect(scoreWeights({ ...settings, recency_half_life_days: 14 })[2].description).toContain("14 días");
    expect(scoreWeights({ ...settings, recency_half_life_days: 1 })[2].description).toContain("1 día");
  });

  it("accepts numeric strings (numeric columns may arrive as text)", () => {
    expect(toPercent("0.35" as unknown as number)).toBe(35);
  });
});

describe("fallbackText", () => {
  it("states the fallback factor", () => {
    expect(fallbackText(settings)).toContain("0,5");
  });
});
