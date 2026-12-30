"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { boxesToRestore, neighbour, placeOf, resultOf, withGaps, type Place, type RowGroup } from "@/lib/admin/saved-rows";

/** `again`: the edit control of the row, shown in the gap it leaves, to correct a mistake. */
type Row = { id: string; node: ReactNode; again?: ReactNode };

/**
 * `capture` is called before saving a row, with the control that was used; its answer, with the saved name,
 * or `null` if nothing was saved.
 */
const SavedRowsContext = createContext<{ capture: (id: string, from: Element | null) => (name: string | null) => void } | null>(null);
export const useSavedRows = () => useContext(SavedRowsContext);

/** The new name of a saved entry, for the control shown in its gap. */
const SavedNameContext = createContext<string | null>(null);
export const useSavedName = () => useContext(SavedNameContext);

type Saved = {
  place: Place;
  /** `null` while it is being saved. */
  name: string | null;
  /** Render of the list the save started from: the outcome is known once another one arrives. */
  stamp: string;
  turn: number;
  /** Where the row was on screen and how tall, so that nothing moves. */
  top: number;
  height: number;
  again?: ReactNode;
  /** Saved again from its gap: the gap holds the window, so it stays while saving. */
  fromGap: boolean;
  result?: ReturnType<typeof resultOf>;
};

type Props = {
  groups: RowGroup<Row>[];
  /** Changes with each render of the list on the server. */
  stamp: string;
  /** Why a saved entry is still listed, and why it is not. */
  stillReason: string;
  goneReason: string;
  /** Title of the screen, for the focus when no row is left. */
  headingId: string;
};

/** Height the fixed bar of a list takes at the bottom. */
const BAR_ROOM = 96;
const NOTE = "rounded-lg border bg-muted p-3 text-sm wrap-anywhere";

/**
 * SPEC029 / D6 — Rows by category that are saved from a window without leaving the list: the scroll does not
 * move, the outcome is said next to the row (or in the gap it leaves), announced once, and the focus goes to
 * its "Corregir" or to the next one. Each row marks that control with `data-edit={id}`.
 */
export function SavedRows({ groups, stamp, stillReason, goneReason, headingId }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const live = useRef<HTMLParagraphElement>(null);
  const [saved, setSaved] = useState<Record<string, Saved>>({});
  const [turn, setTurn] = useState(0);
  const latest = useRef({ groups, stamp });
  useLayoutEffect(() => {
    latest.current = { groups, stamp };
  });
  const turns = useRef(0);
  const handled = useRef(0);
  const latestSaved = useRef(saved);
  /** How each box was left, also of rows that are not listed any more. */
  const ticks = useRef<Record<string, boolean>>({});
  const allBoxes = useCallback(() => [...(root.current?.querySelectorAll<HTMLInputElement>('input[name="item"]') ?? [])], []);

  const capture = useCallback(
    (id: string, from: Element | null) => {
      const { groups, stamp } = latest.current;
      const previous = latestSaved.current[id];
      const slot = from?.closest("[data-slot]");
      const fromGap = !!previous && !!slot?.getAttribute("data-slot")?.startsWith("gap:");
      const place = fromGap ? previous.place : placeOf(groups, id);
      const current = ++turns.current;
      allBoxes().forEach((box) => (ticks.current[box.value] = box.checked));
      if (place) {
        const box = slot?.getBoundingClientRect();
        const again = groups.flatMap((g) => g.rows).find((row) => row.id === id)?.again ?? previous?.again;
        setSaved((all) => ({ ...all, [id]: { place, name: null, stamp, turn: current, top: box?.top ?? 0, height: box?.height ?? 0, again, fromGap } }));
      }
      return (name: string | null) => {
        setSaved((all) => {
          const next = { ...all };
          if (next[id]?.turn !== current) return all;
          if (name !== null) next[id] = { ...next[id], name };
          // Nothing saved: what was said before about this row stays.
          else if (previous) next[id] = previous;
          else delete next[id];
          return next;
        });
        if (name !== null) setTurn(current);
      };
    },
    [allBoxes],
  );
  const context = useMemo(() => ({ capture }), [capture]);
  useLayoutEffect(() => {
    latestSaved.current = saved;
  });

  const settled = (s: Saved) => s.name !== null && s.stamp !== stamp;
  // Adjusted while rendering: the redrawn list is here and the outcome is fixed with it.
  if (Object.values(saved).some((s) => settled(s) && !s.result)) {
    setSaved((all) =>
      Object.fromEntries(Object.entries(all).map(([id, s]) => [id, settled(s) && !s.result ? { ...s, result: resultOf(groups, s.place) } : s])),
    );
  }
  const results = Object.values(saved).map((s) => ({ ...s, ...(s.result ?? resultOf(groups, s.place)) }));
  const text = (r: (typeof results)[number]) => {
    if (r.outcome === "stays") return `Entrada actualizada. Sigue en la lista porque ${stillReason}`;
    if (r.outcome === "gone") return `Entrada actualizada: ${r.name}. Sale de la lista porque ${goneReason}`;
    return `Entrada actualizada: ${r.name}. Ahora está en otro sitio de la lista, en «${r.label}», porque ${stillReason}`;
  };

  const gaps = results.filter((r) => r.outcome === "gone" || (r.outcome === "moved" && settled(r)) || (r.fromGap && !settled(r))).map((r) => r.place);

  // Once per save, when the redrawn list is here.
  const last = results.find((r) => r.turn === turn && settled(r));
  const message = last ? (last.outcome === "stays" ? `${last.name}. ${text(last)}` : text(last)) : "";
  // Before painting: a row that arrives above (another category, another order) must not push the place away.
  const aligned = useRef(0);
  useLayoutEffect(() => {
    if (!last || aligned.current === last.turn) return;
    aligned.current = last.turn;
    const slot = root.current?.querySelector(`[data-slot="${CSS.escape(last.outcome === "stays" ? last.place.id : `gap:${last.place.id}`)}"]`);
    if (slot) window.scrollBy({ top: slot.getBoundingClientRect().top - last.top, behavior: "instant" });
  });
  useEffect(() => {
    if (!last || handled.current === last.turn) return;
    handled.current = last.turn;
    // A row that changed category is a new element: its box comes back with its default.
    const wrong = boxesToRestore(allBoxes(), ticks.current);
    wrong.forEach((box) => (box.checked = !box.checked));
    wrong[0]?.dispatchEvent(new Event("change", { bubbles: true }));

    const id = last.outcome === "stays" ? last.place.id : neighbour(groups, last.place);
    let frames = 0;
    // The window keeps the focus inside until it has closed.
    const focus = () => {
      if (document.querySelector('[role="dialog"]') && frames++ < 60) return void requestAnimationFrame(focus);
      const escaped = id && CSS.escape(id);
      const target = escaped ? root.current?.querySelector<HTMLElement>(`[data-slot="${escaped}"] [data-edit="${escaped}"]`) : document.getElementById(headingId);
      target?.focus({ preventScroll: true });
      // Kept in place, unless the row would be out of sight (below the fixed bar or above the window).
      const box = id ? target?.getBoundingClientRect() : undefined;
      const lowest = window.innerHeight - BAR_ROOM;
      if (box && box.top > lowest) window.scrollBy({ top: box.bottom - lowest, behavior: "instant" });
      else if (box && box.bottom < 0) window.scrollBy({ top: box.top - 8, behavior: "instant" });
      if (live.current) live.current.textContent = message;
    };
    if (live.current) live.current.textContent = "";
    requestAnimationFrame(focus);
  });

  return (
    <SavedRowsContext value={context}>
      <div ref={root} className="flex flex-col gap-4 empty:hidden">
        {withGaps(groups, gaps).map((group) => (
          <section key={group.key} aria-labelledby={`cat-${group.key}`} className="flex flex-col gap-1">
            <h2 id={`cat-${group.key}`} className="text-base font-semibold break-words">
              {group.label} ({group.rows.filter((item) => item.row).length})
            </h2>
            <ul className="flex flex-col border-t">
              {group.rows.map((item) => {
                const result = results.find((r) => r.place.id === (item.gap?.id ?? item.id));
                if (item.gap) {
                  return (
                    <li key={item.id} data-slot={item.id} className="flex flex-col items-start gap-2 border-b py-2" style={{ minHeight: result?.height }}>
                      {result && (
                        <>
                          <p className={`${NOTE} self-stretch`}>{result.name !== null && settled(result) ? `✓ ${text(result)}` : "Guardando…"}</p>
                          <SavedNameContext value={result.name}>{result.again}</SavedNameContext>
                        </>
                      )}
                    </li>
                  );
                }
                return (
                  <li key={item.id} data-slot={item.id} className="flex flex-col gap-2 border-b py-2 has-[input:checked]:bg-muted">
                    {item.row.node}
                    {/* A row that moved says so in its gap; here, only why it is still listed. */}
                    {result && settled(result) && (
                      <p className={`${NOTE} bg-background`}>✓ {result.outcome === "moved" ? `Entrada actualizada. Sigue en la lista porque ${stillReason}` : text(result)}</p>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
      <p ref={live} role="status" className="sr-only" />
    </SavedRowsContext>
  );
}
