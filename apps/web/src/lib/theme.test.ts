import { describe, expect, it } from "vitest";
import { isDark, oppositeTheme, parseTheme } from "./theme";

describe("parseTheme", () => {
  it("keeps an explicit light or dark choice", () => {
    expect(parseTheme("light")).toBe("light");
    expect(parseTheme("dark")).toBe("dark");
  });

  it("follows the system with nothing saved, 'system' or an unknown value", () => {
    for (const value of [null, "system", "", "blue"]) expect(parseTheme(value)).toBe("system");
  });
});

describe("isDark", () => {
  it("follows the system only without an explicit choice", () => {
    expect(isDark("system", true)).toBe(true);
    expect(isDark("system", false)).toBe(false);
    expect(isDark("light", true)).toBe(false);
    expect(isDark("dark", false)).toBe(true);
  });
});

describe("oppositeTheme", () => {
  it("switches away from what is on screen", () => {
    expect(oppositeTheme(true)).toBe("light");
    expect(oppositeTheme(false)).toBe("dark");
  });
});
