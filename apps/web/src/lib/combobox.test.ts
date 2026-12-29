import { describe, expect, it } from "vitest";
import { countMessage, fittingSuggestions, keyAction, matchRange, openingIndex, parseNames, type ListState } from "./combobox";
import { suggestNames } from "./name-suggestions";

const open = (active: number, count = 3): ListState => ({ open: true, active, count });
const closed: ListState = { open: false, active: -1, count: 0 };

describe("keyAction", () => {
  it("moves through the options with the arrows and wraps", () => {
    expect(keyAction(open(-1), { key: "ArrowDown" })).toEqual({ type: "move", active: 0 });
    expect(keyAction(open(2), { key: "ArrowDown" })).toEqual({ type: "move", active: 0 });
    expect(keyAction(open(-1), { key: "ArrowUp" })).toEqual({ type: "move", active: 2 });
    expect(keyAction(open(0), { key: "ArrowUp" })).toEqual({ type: "move", active: 2 });
  });

  it("opens a closed list with the arrows", () => {
    expect(keyAction(closed, { key: "ArrowDown" })).toEqual({ type: "open", active: 0 });
    expect(keyAction(closed, { key: "ArrowUp" })).toEqual({ type: "open", active: -2 });
    expect(keyAction(closed, { key: "ArrowDown", altKey: true })).toEqual({ type: "open", active: -1 });
    expect(openingIndex(-2, 4)).toBe(3);
    expect(openingIndex(-1, 4)).toBe(-1);
    expect(openingIndex(0, 4)).toBe(0);
  });

  it("chooses with Enter only when an option is active", () => {
    expect(keyAction(open(1), { key: "Enter" })).toEqual({ type: "choose" });
    expect(keyAction(open(-1), { key: "Enter" })).toEqual({ type: "dismiss" });
    expect(keyAction(closed, { key: "Enter" })).toBeNull();
  });

  it("closes with Escape and leaves it to the field when there is no list", () => {
    expect(keyAction(open(1), { key: "Escape" })).toEqual({ type: "close" });
    expect(keyAction(closed, { key: "Escape" })).toBeNull();
  });

  it("closes on Tab and caret keys without choosing", () => {
    for (const key of ["Tab", "ArrowLeft", "ArrowRight", "Home", "End"]) {
      expect(keyAction(open(1), { key })).toEqual({ type: "dismiss" });
      expect(keyAction(closed, { key })).toBeNull();
    }
    expect(keyAction(open(1), { key: "Tab", shiftKey: true })).toEqual({ type: "dismiss" });
  });

  it("ignores keys of an IME composition and with modifiers", () => {
    expect(keyAction(open(1), { key: "Enter", isComposing: true })).toBeNull();
    expect(keyAction(open(1), { key: "Enter", keyCode: 229 })).toBeNull();
    expect(keyAction(open(1), { key: "ArrowDown", shiftKey: true })).toBeNull();
    expect(keyAction(open(1), { key: "a" })).toBeNull();
  });
});

describe("fittingSuggestions", () => {
  const found = suggestNames([{ name: "kstuff-ng" }], "kst 9.00", 3);

  it("drops the names that would not fit in the field", () => {
    expect(fittingSuggestions("kst 9.00", found, 14)).toEqual(found);
    expect(fittingSuggestions("kst 9.00", found, 13)).toEqual([]);
    expect(fittingSuggestions("kst 9.00", found, -1)).toEqual(found);
  });
});

describe("matchRange", () => {
  it("finds the typed part in the written name", () => {
    expect(matchRange("kstuff-ng", "kst")).toEqual([0, 3]);
    expect(matchRange("kstuff-ng", "stuffn")).toEqual([1, 8]);
    expect(matchRange("Únicode", "uni")).toEqual([0, 3]);
    expect(matchRange("PS5_RetroArch", "ps5 ret")).toEqual([0, 7]);
    expect(matchRange("kstuff-ng", "zzz")).toBeNull();
    expect(matchRange("kstuff-ng", "")).toBeNull();
  });
});

describe("countMessage and parseNames", () => {
  it("announces the number of options", () => {
    expect([0, 1, 6].map(countMessage)).toEqual(["Sin sugerencias", "1 sugerencia", "6 sugerencias"]);
  });

  it("keeps only well formed names", () => {
    expect(parseNames({ names: [{ name: "etaHEN" }, { category: "x" }, null] })).toEqual([{ name: "etaHEN" }]);
    expect(parseNames({ error: "x" })).toEqual([]);
    expect(parseNames(null)).toEqual([]);
  });
});
