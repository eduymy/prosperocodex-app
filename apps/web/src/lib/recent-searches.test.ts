import { describe, expect, it } from "vitest";
import {
  addRecentSearch,
  readRecentSearches,
  RECENT_SEARCHES_LIMIT,
  removeRecentSearch,
  serializeRecentSearches,
  type RecentSearch,
} from "./recent-searches";
import { MAX_QUERY_LENGTH, MIN_QUERY_LENGTH } from "./search";
import { canonicalFirmware } from "./search-firmware";

const search = (q: string, fw = ""): RecentSearch => ({ q, fw });
const texts = (list: readonly RecentSearch[]) => list.map((entry) => entry.q);
const addAll = (...entries: RecentSearch[]) => entries.reduce(addRecentSearch, [] as RecentSearch[]);

describe("addRecentSearch", () => {
  it("keeps the last five, newest first", () => {
    const list = addAll(...["uno", "dos", "tres", "cuatro", "cinco", "seis"].map((q) => search(q)));
    expect(RECENT_SEARCHES_LIMIT).toBe(5);
    expect(texts(list)).toEqual(["seis", "cinco", "cuatro", "tres", "dos"]);
  });

  it("moves a repeated search to the top, ignoring case and spare spaces", () => {
    const list = addAll(search("exploit webkit"), search("kstuff"), search("  Exploit   WEBKIT "));
    expect(list).toEqual([search("Exploit WEBKIT"), search("kstuff")]);
  });

  it("keeps the same text with another firmware apart", () => {
    const list = addAll(search("kstuff"), search("kstuff", "9.00"), search("kstuff", "10.01"));
    expect(list).toEqual([search("kstuff", "10.01"), search("kstuff", "9.00"), search("kstuff")]);
  });

  it("changes nothing with an invalid search", () => {
    const list = [search("kstuff")];
    expect(addRecentSearch(list, search("a"))).toEqual(list);
    expect(addRecentSearch(list, search("a".repeat(201)))).toEqual(list);
  });
});

describe("removeRecentSearch", () => {
  it("removes only that search", () => {
    const list = [search("kstuff", "9.00"), search("kstuff"), search("etaHEN")];
    expect(removeRecentSearch(list, search("KSTUFF"))).toEqual([search("kstuff", "9.00"), search("etaHEN")]);
    expect(removeRecentSearch([search("kstuff")], search("kstuff"))).toEqual([]);
  });
});

describe("readRecentSearches", () => {
  it("reads back what was serialized", () => {
    const list = [search("kstuff", "9.00"), search("etaHEN")];
    expect(readRecentSearches(serializeRecentSearches(list))).toEqual(list);
  });

  it("is empty for missing, corrupt or non-list values", () => {
    for (const stored of [null, "", "{oops", "null", "7", '"kstuff"', '{"q":"kstuff","fw":""}']) {
      expect(readRecentSearches(stored)).toEqual([]);
    }
  });

  it("discards the invalid entries one by one", () => {
    const stored = JSON.stringify([
      null,
      "kstuff",
      ["kstuff"],
      { q: 5, fw: "" },
      { q: "sin firmware" },
      { q: "número", fw: 9 },
      { q: " a ", fw: "" },
      { q: "a".repeat(201), fw: "" },
      { q: "mal", fw: "9" },
      { q: "mal", fw: "9.0" },
      { q: "mal", fw: "09.00" },
      { q: "mal", fw: "nueve" },
      { q: "ok", fw: "9.00", extra: true },
    ]);
    expect(readRecentSearches(stored)).toEqual([search("ok", "9.00")]);
  });

  it("accepts texts at both bounds of the search and any canonical firmware", () => {
    const list = [search("a".repeat(MIN_QUERY_LENGTH)), search("b".repeat(MAX_QUERY_LENGTH))];
    expect(readRecentSearches(serializeRecentSearches(list))).toEqual(list);
    for (const raw of ["0", "9", "13.6", "99.99"]) {
      const entry = search("kstuff", canonicalFirmware(raw) ?? "none");
      expect(readRecentSearches(serializeRecentSearches([entry]))).toEqual([entry]);
    }
  });

  it("removes repeated entries and the ones past the limit", () => {
    const stored = JSON.stringify(
      ["uno", "UNO", "dos", "tres", "cuatro", "cinco", "seis"].map((q) => search(q)),
    );
    expect(texts(readRecentSearches(stored))).toEqual(["uno", "dos", "tres", "cuatro", "cinco"]);
  });
});
