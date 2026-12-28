import { describe, expect, it } from "vitest";

import { coarsenFilters as _coarsen, noSearchFilters as _none, parseSearchFilters, sortResults as _sort } from "./search";

describe("sortResults (SPEC015 / D1)", () => {
  const rows = [
    { id: "a", published_at: "2026-01-01T00:00:00Z", score: 0.9 },
    { id: "b", published_at: "2026-03-01T00:00:00Z", score: 0.1 },
    { id: "c", published_at: "2026-03-01T00:00:00Z", score: 0.5 },
    { id: "d", published_at: "2026-03-01T00:00:00Z", score: 0.5 },
  ];
  it("keeps the relevance order and returns a copy", () => {
    const out = _sort(rows, "relevancia");
    expect(out.map((r) => r.id)).toEqual(["a", "b", "c", "d"]);
    expect(out).not.toBe(rows);
  });
  it("sorts by date descending with score then position as tie-break", () => {
    expect(_sort(rows, "fecha").map((r) => r.id)).toEqual(["c", "d", "b", "a"]);
  });
  it("does not mutate the input and keeps the same candidates", () => {
    const before = rows.map((r) => r.id);
    const out = _sort(rows, "fecha");
    expect(rows.map((r) => r.id)).toEqual(before);
    expect(out).toHaveLength(rows.length);
  });
});

describe("coarsenFilters", () => {
  it("rounds publishedAfter down to the hour and leaves null alone", () => {
    const now = new Date("2026-12-28T10:23:45.678Z");
    const p = parseSearchFilters({ desde: "mes" }, now);
    expect(_coarsen(p).filters.publishedAfter).toBe("2026-11-28T10:00:00.000Z");
    expect(_coarsen(_none(now)).filters.publishedAfter).toBeNull();
  });
});
