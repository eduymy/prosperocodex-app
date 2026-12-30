import { describe, expect, it } from "vitest";
import { boxesToRestore, neighbour, outcomeOf, placeOf, resultOf, withGaps, type RowGroup } from "./saved-rows";

const list = (...groups: [string, string][]): RowGroup[] => groups.map(([key, ids]) => ({ key, label: key.toUpperCase(), rows: ids.split(" ").filter(Boolean).map((id) => ({ id })) }));
const before = list(["a", "a1 a2"], ["b", "b1"], ["c", "c1 c2"]);
const place = (id: string) => placeOf(before, id)!;
const shown = (groups: RowGroup[], ...gaps: string[]) => withGaps(groups, gaps.map(place)).map((g) => `${g.key}:${g.rows.map((r) => r.id).join(",")}`);

describe("outcomeOf", () => {
  it("stays when nothing changes around it", () => expect(outcomeOf(before, place("c1"))).toBe("stays"));
  it("stays when other rows leave", () => expect(outcomeOf(list(["a", "a2"], ["c", "c1"]), place("c1"))).toBe("stays"));
  it("is gone when it is not listed", () => expect(outcomeOf(list(["a", "a1 a2"]), place("b1"))).toBe("gone"));
  it("moves to another category", () => expect(outcomeOf(list(["a", "a1 a2 b1"], ["c", "c1 c2"]), place("b1"))).toBe("moved"));
  it("moves within its category after a rename", () => expect(outcomeOf(list(["a", "a2 a1"], ["b", "b1"], ["c", "c1 c2"]), place("a1"))).toBe("moved"));
});

describe("withGaps", () => {
  it("leaves the gap where the row was", () => expect(shown(list(["a", "a2"], ["b", "b1"]), "a1")).toEqual(["a:gap:a1,a2", "b:b1"]));
  it("keeps a category that has emptied, in its place", () =>
    expect(shown(list(["a", "a1 a2"], ["c", "c1 c2"]), "b1")).toEqual(["a:a1,a2", "b:gap:b1", "c:c1,c2"]));
  it("keeps the order of several gaps", () => {
    const later = placeOf(list(["a", "a1 a2"], ["c", "c2"]), "c2")!;
    const groups = withGaps(list(["a", "a1 a2"]), [place("c1"), { ...later, idsBefore: ["a1", "a2", "c1"] }]);
    expect(groups.at(-1)!.rows.map((r) => r.id)).toEqual(["gap:c1", "gap:c2"]);
  });
  it("shows everything gone", () => expect(shown([], "b1")).toEqual(["b:gap:b1"]));
});

describe("neighbour", () => {
  it("takes the next row, also of another category", () => expect(neighbour(list(["a", "a1 a2"], ["c", "c1 c2"]), place("b1"))).toBe("c1"));
  it("takes the previous one for the last row", () => expect(neighbour(list(["c", "c1"]), place("c2"))).toBe("c1"));
  it("has none in an empty list", () => expect(neighbour([], place("b1"))).toBeNull());
});

describe("resultOf", () => {
  it("names the category it is in now", () => expect(resultOf(list(["a", "a1 a2 b1"], ["c", "c1 c2"]), place("b1"))).toEqual({ outcome: "moved", label: "A" }));
  it("keeps the old category of an entry that is not listed", () => expect(resultOf(list(["a", "a1"]), place("b1"))).toEqual({ outcome: "gone", label: "B" }));
});

describe("boxesToRestore", () => {
  const box = (value: string, checked: boolean) => ({ value, checked });
  it("takes the ones that came back ticked or unticked, not the new ones", () =>
    expect(boxesToRestore([box("a", true), box("b", false), box("c", true), box("d", true)], { a: false, b: true, c: true }).map((b) => b.value)).toEqual(["a", "b"]));
});
