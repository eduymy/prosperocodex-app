import { describe, expect, it } from "vitest";
import { buildNameList, NAMES_CACHE_CONTROL, searchNamesResponse } from "./search-names";

const labels = new Map([["payload", "Payloads"], ["exploit", "Exploits"]]);

describe("buildNameList", () => {
  it("joins followed repos and matrix projects, once each and in order", () => {
    const list = buildNameList(
      [
        { full_name: "ntfargo/Relapse-Exploit", category: "exploit" },
        { full_name: "EchoStretch/kstuff-ng", category: "payload" },
      ],
      [
        { name: "kstuff-ng", kind: "payload" },
        { name: "Relapse Exploit", kind: "exploit" },
        { name: "Árbol", kind: "exploit" },
      ],
      labels,
    );
    expect(list).toEqual([
      { name: "Árbol", category: "Exploits" },
      { name: "kstuff-ng", category: "Payloads" },
      { name: "Relapse-Exploit", category: "Exploits" },
    ]);
  });

  it("joins forks and takes the category from whichever has it", () => {
    const list = buildNameList(
      [{ full_name: "a/Tool", category: null }, { full_name: "b/tool", category: "payload" }],
      [],
      labels,
    );
    expect(list).toEqual([{ name: "Tool", category: "Payloads" }]);
  });

  it("leaves out an unknown category and empty names", () => {
    expect(buildNameList([{ full_name: "a/b-c", category: "nope" }], [{ name: "  ", kind: null }], labels)).toEqual([
      { name: "b-c" },
    ]);
  });
});

describe("searchNamesResponse", () => {
  it("answers the names with a browser cache", async () => {
    const response = await searchNamesResponse(async () => ({ ok: true, names: [{ name: "a" }] }));
    expect(response).toEqual({ status: 200, body: { names: [{ name: "a" }] }, headers: { "Cache-Control": NAMES_CACHE_CONTROL } });
  });

  it("answers a clean 503 that is not cached", async () => {
    const response = await searchNamesResponse(async () => ({ ok: false }));
    expect(response).toEqual({ status: 503, body: { error: "nombres no disponibles" }, headers: { "Cache-Control": "no-store" } });
  });
});
