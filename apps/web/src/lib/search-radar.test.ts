import { describe, expect, it } from "vitest";
import type { RadarData } from "./get-radar";
import type { RadarEntry } from "./radar";
import { buildRadarAnswer } from "./search-radar";

const KINDS = { exploit: 1, hen: 2, payload: 3 } as const;

function entry(name: string, over: Partial<RadarEntry> = {}): RadarEntry {
  const kind = (over.kind ?? "payload") as keyof typeof KINDS;
  return {
    id: name,
    name,
    kind,
    kind_label: kind,
    kind_order: KINDS[kind],
    repo_full_name: null,
    firmware_min: null,
    firmware_max: 9.6,
    state: "works",
    source_url: "https://example.com/source",
    verified_at: "2026-12-01",
    notes: null,
    stale: false,
    latest_release_tag: null,
    latest_release_at: null,
    ...over,
  };
}

const data = (entries: RadarEntry[]): RadarData => ({
  ok: true,
  info: {
    latest_firmware: 13.6,
    latest_source_url: "https://example.com/fw",
    latest_verified_at: "2026-12-01",
    stale_after_days: 90,
  },
  matrix: [],
  entries,
  signals: [],
});

const names = (entries: RadarEntry[], query = "") =>
  buildRadarAnswer("9.00", query, data(entries))?.items.map((e) => e.name);

/** True when the project is read as named: it jumps over one that would otherwise go first. */
const named = (query: string, name: string, over: Partial<RadarEntry> = {}) =>
  names([entry("aaa", { kind: "exploit" }), entry(name, over)], query)?.[0] === name;

describe("buildRadarAnswer: projects named in the question", () => {
  it("matches ignoring case, accents and hyphens, also by a word of the name", () => {
    expect(named("kstuff en 9.00", "kstuff-ng")).toBe(true);
    expect(named("KStuff-NG", "kstuff-ng")).toBe(true);
    expect(named("kstuffng", "kstuff-ng")).toBe(true);
    expect(named("como uso eta hen", "etaHEN")).toBe(true);
    expect(named("éxito", "Exito")).toBe(true);
    expect(named("bdjb 9.00", "BD-JB")).toBe(true);
    expect(named("websrv 9.00", "Web server", { repo_full_name: "someone/ps5-payload-websrv" })).toBe(true);
  });

  it("does not take a common word, a number or a part of a word as a name", () => {
    expect(named("ps5 homebrew loader", "Homebrew Store")).toBe(false);
    expect(named("jailbreak payload ps5", "ps5-payload-thing")).toBe(false);
    expect(named("how to jailbreak 9.00", "Loader 9.00")).toBe(false);
    expect(named("kstu", "kstuff-ng")).toBe(false);
    expect(named("", "kstuff-ng")).toBe(false);
  });
});

describe("buildRadarAnswer: order and selection", () => {
  it("shows four at most, working before partial, taking categories in turns", () => {
    const entries = [
      entry("e1", { kind: "exploit" }),
      entry("e2", { kind: "exploit" }),
      entry("e3", { kind: "exploit" }),
      entry("h1", { kind: "hen", state: "partial" }),
      entry("p1"),
      entry("p2"),
    ];
    expect(names(entries)).toEqual(["e1", "p1", "e2", "p2"]);
  });

  it("puts fresh verifications first inside a category", () => {
    expect(names([entry("a", { stale: true }), entry("b")])).toEqual(["b", "a"]);
  });

  it("never shows a patched project, not even when it is named", () => {
    const entries = [entry("works-one"), entry("kstuff-old", { state: "patched" }), entry("kstuff-ng")];
    expect(names(entries)).toEqual(["kstuff-ng", "works-one"]);
    expect(names(entries, "kstuff")).toEqual(["kstuff-ng", "works-one"]);
  });
});

describe("buildRadarAnswer: messages and totals", () => {
  it("counts the rows that cover the version, without the patched ones", () => {
    const rows = [entry("a", { kind: "exploit" }), entry("b", { state: "partial" }), entry("c", { state: "patched" })];
    const answer = buildRadarAnswer("9", "", data(rows));
    expect(answer).toMatchObject({ fw: "9.00", total: 2, message: null, staleAfterDays: 90 });
  });

  it("says there is nothing verified", () => {
    expect(buildRadarAnswer("9.00", "", data([]))).toMatchObject({
      items: [],
      total: 0,
      message: "El radar no tiene proyectos verificados para 9.00.",
    });
  });

  it("keeps the warnings of the radar", () => {
    expect(buildRadarAnswer("9.00", "", data([entry("a", { state: "patched" })]))?.message).toContain(
      "no tiene proyectos verificados",
    );
    expect(buildRadarAnswer("9.00", "", data([entry("a")]))?.message).toContain("Ningún exploit verificado");
    expect(buildRadarAnswer("20.00", "", data([]))?.message).toContain("aún no existe");
  });

  it("paints nothing when the radar fails or the version is not a firmware", () => {
    expect(buildRadarAnswer("9.00", "", { ok: false })).toBeNull();
    expect(buildRadarAnswer("abc", "", data([]))).toBeNull();
  });
});
