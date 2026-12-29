import { describe, expect, it } from "vitest";
import { applySuggestion, foldName, suggestNames, type ProjectName } from "./name-suggestions";

const NAMES: ProjectName[] = [
  "etaHEN-lite", "kstuff-ng", "onionHEN", "PS5_RetroArch", "ps5-theme", "Relapse Exploit", "ShadowMountPlus", "Únicode",
].map((name) => ({ name }));

/** `|` marks the caret; without it the caret is at the end. */
function typed(marked: string, names = NAMES) {
  const at = marked.indexOf("|");
  const text = marked.replace("|", "");
  const caret = at < 0 ? text.length : at;
  return { text, found: suggestNames(names, text, caret) };
}
const found = (marked: string) => typed(marked).found.map((s) => s.name);
const choose = (marked: string) => {
  const { text, found } = typed(marked);
  return applySuggestion(text, found[0]);
};

describe("suggestNames", () => {
  it("needs two letters", () => {
    expect(found("k")).toEqual([]);
    expect(found("ks")).toEqual(["kstuff-ng"]);
    expect(found("")).toEqual([]);
  });

  it("puts the names that start with the word before the ones that contain it", () => {
    const names = ["a-hen", "hen-loader", "onionHEN", "Henkaku"].map((name) => ({ name }));
    expect(typed("hen", names).found.map((s) => s.name)).toEqual(["hen-loader", "Henkaku", "a-hen", "onionHEN"]);
  });

  it("returns six at most, the prefixes first", () => {
    const names = ["x-ab", "ab1", "ab2", "ab3", "ab4", "ab5", "ab6"].map((name) => ({ name }));
    expect(typed("ab", names).found.map((s) => s.name)).toEqual(["ab1", "ab2", "ab3", "ab4", "ab5", "ab6"]);
  });

  it("ignores case, accents, hyphens and underscores", () => {
    expect(found("KSTUFFN")).toEqual(["kstuff-ng"]);
    expect(found("unico")).toEqual(["Únicode"]);
    expect(found("ùnico")).toEqual(["Únicode"]);
    expect(found("ps5ret")).toEqual(["PS5_RetroArch"]);
    expect(found("ps5-th")).toEqual(["ps5-theme"]);
    expect(foldName("Étá-HEN_ x")).toBe("etahenx");
  });

  it("finds nothing for unknown words or between words", () => {
    expect(found("zzz")).toEqual([]);
    expect(found("kst ")).toEqual([]);
    expect(found("|kst")).toEqual([]);
    expect(found("kst 9.00")).toEqual([]);
  });

  it("keeps the category", () => {
    expect(suggestNames([{ name: "kstuff-ng", category: "Payloads" }], "kst", 3)).toEqual([
      { name: "kstuff-ng", category: "Payloads", start: 0, end: 3 },
    ]);
  });

  it("does not join ordinary words that are not parts of a name", () => {
    const names = [{ name: "det-latest" }];
    expect(typed("de t", names).found).toEqual([]);
    expect(typed("de te", names).found.map((s) => s.start)).toEqual([3]);
  });

  it("does not join words across punctuation", () => {
    expect(found("relapse, ex")).toEqual(["Relapse Exploit"]);
    expect(typed("relapse, ex").found[0].start).toBe(9);
  });
});

describe("applySuggestion", () => {
  it("completes the word and keeps the firmware", () => {
    expect(choose("kst| 9.00")).toEqual({ text: "kstuff-ng 9.00", caret: 9 });
  });

  it("replaces a word in the middle of the question", () => {
    expect(choose("¿cómo cargo kst| en 9.00?")).toEqual({ text: "¿cómo cargo kstuff-ng en 9.00?", caret: 21 });
  });

  it("replaces the whole word when the caret is inside it", () => {
    expect(choose("ks|tuf 9.00")).toEqual({ text: "kstuff-ng 9.00", caret: 9 });
  });

  it("keeps the punctuation around the word", () => {
    expect(choose("¿(kst|)?").text).toBe("¿(kstuff-ng)?");
    expect(choose("usar kst|.").text).toBe("usar kstuff-ng.");
  });

  it("replaces every typed word of a name of several words", () => {
    expect(choose("relapse ex| 9.00")).toEqual({ text: "Relapse Exploit 9.00", caret: 15 });
    expect(choose("probar Relapse e").text).toBe("probar Relapse Exploit");
    expect(choose("shadow mou").text).toBe("ShadowMountPlus");
    expect(choose("el ps5 retroarch").text).toBe("el PS5_RetroArch");
    expect(choose("ps5 th").text).toBe("ps5-theme");
    expect(suggestNames([{ name: "ps5upload" }], "ps5 up", 6)[0].start).toBe(0);
  });

  it("completes a name of several words from its second word", () => {
    expect(choose("expl| 9.00").text).toBe("Relapse Exploit 9.00");
  });
});
