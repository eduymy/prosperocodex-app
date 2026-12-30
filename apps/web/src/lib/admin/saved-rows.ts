/**
 * SPEC029 / D6 — Pure logic of a list whose rows are saved without leaving it: what happened to the saved
 * row once the list is redrawn, and the gap it leaves when it is no longer where it was.
 */

export type RowGroup<R extends { id: string } = { id: string }> = { key: string; label: string; rows: R[] };

/** Where a row was when it was saved. */
export type Place = { id: string; group: string; label: string; groupsBefore: string[]; idsBefore: string[]; idsAfter: string[] };

const idsOf = (groups: readonly RowGroup[]) => groups.flatMap((g) => g.rows.map((r) => r.id));

export function placeOf(groups: readonly RowGroup[], id: string): Place | null {
  const at = groups.findIndex((g) => g.rows.some((r) => r.id === id));
  if (at < 0) return null;
  const all = idsOf(groups);
  const index = all.indexOf(id);
  return { id, group: groups[at].key, label: groups[at].label, groupsBefore: groups.slice(0, at).map((g) => g.key), idsBefore: all.slice(0, index), idsAfter: all.slice(index + 1) };
}

/**
 * `stays`: it is where it was. `moved`: still listed, in another category or order. `gone`: not listed.
 * Rows that came or went meanwhile do not count as a move.
 */
export function outcomeOf(groups: readonly RowGroup[], place: Place): "stays" | "moved" | "gone" {
  const now = placeOf(groups, place.id);
  if (!now) return "gone";
  if (now.group !== place.group) return "moved";
  const common = new Set(idsOf(groups));
  const old = new Set([...place.idsBefore, ...place.idsAfter]);
  const before = (ids: string[]) => ids.filter((i) => common.has(i) && old.has(i)).join();
  return before(now.idsBefore) === before(place.idsBefore) ? "stays" : "moved";
}

export type ListItem<R> = { row: R; gap?: undefined } | { gap: Place; row?: undefined };

/** The groups with a gap where each of those rows was, also in a category that has emptied. */
export function withGaps<R extends { id: string }>(groups: readonly RowGroup<R>[], gaps: readonly Place[]): RowGroup<ListItem<R> & { id: string }>[] {
  const result: RowGroup<ListItem<R> & { id: string }>[] = groups.map((g) => ({ ...g, rows: g.rows.map((row) => ({ id: row.id, row })) }));
  for (const gap of gaps) {
    let group = result.find((g) => g.key === gap.group);
    if (!group) {
      group = { key: gap.group, label: gap.label, rows: [] };
      const previous = result.findLastIndex((g) => gap.groupsBefore.includes(g.key));
      result.splice(previous + 1, 0, group);
    }
    const previous = group.rows.findLastIndex((item) => gap.idsBefore.includes(item.gap?.id ?? item.id));
    group.rows.splice(previous + 1, 0, { id: `gap:${gap.id}`, gap });
  }
  return result;
}

/** Row that takes the focus when the saved one has left its place: the next one, or else the previous one. */
export function neighbour(groups: readonly RowGroup[], place: Place): string | null {
  const present = new Set(idsOf(groups));
  return place.idsAfter.find((id) => present.has(id)) ?? place.idsBefore.findLast((id) => present.has(id)) ?? null;
}

/** What a save ended in, with the category it is in now: fixed when the redrawn list arrives, so that it does not
 * change if the entry leaves later. */
export function resultOf(groups: readonly RowGroup[], place: Place): { outcome: ReturnType<typeof outcomeOf>; label: string } {
  return { outcome: outcomeOf(groups, place), label: placeOf(groups, place.id)?.label ?? place.label };
}

/** Boxes that are not as the user left them: a row drawn again comes back with its default. */
export const boxesToRestore = <B extends { value: string; checked: boolean }>(boxes: readonly B[], left: Readonly<Record<string, boolean>>) =>
  boxes.filter((box) => box.value in left && box.checked !== left[box.value]);
