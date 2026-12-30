"use client";

import {
  createContext,
  Component,
  startTransition,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
  type RefObject,
} from "react";
import { runRowAction, type RowActionName } from "@/app/admin/actions/row";
import { ANSWER_LIMIT_MS, isRedirect, isSignedOut, withTimeout } from "@/lib/admin/entry-dialog";
import { anchorRow, errorField, keptNotes, noteHolder, ROW_ACTION_EVENT, type NoteHolder, type RowAnswer } from "@/lib/admin/row-result";
import { placeOf, type Place } from "@/lib/admin/saved-rows";
import { dropStaleParams } from "@/lib/admin/stale-params";

/*
 * SPEC031 / RF2 — Actions of the rows of a list that are done without leaving them. `RowList` wraps the list,
 * each row carries `data-row={id}` and a `RowNote` at its start and at its end, and its forms are `RowForm`.
 * The page stays where it was, the outcome is said next to the row (or where it was), announced once, and the
 * focus stays on it, or goes to the next one, the previous one or the title of the list. Several rows can be
 * sent without waiting: each one says its own outcome. Who has scrolled or moved on meanwhile is left where
 * they are. Without JS, or outside a `RowList`, the form is the plain one, with its redirect and its page notice.
 */

/** Why there is no answer. */
type Failure = "signed-out" | "unknown";
type Outcome = RowAnswer | { failure: Failure };

type Pending = {
  row: string;
  place: Place;
  label: string;
  submitter: HTMLElement | null;
  element: HTMLElement;
  stamp: string;
  /** Order of sending, among all the lists. */
  order: number;
  /** The user has scrolled, clicked or typed since. */
  touched: () => boolean;
};
type Settled = Pending & { outcome: Outcome; redrawn: boolean; field: HTMLElement | null };
type Shown = Settled & { holder: NoteHolder | null; present: boolean };
type Done = (outcome: Outcome, redrawn: boolean, field?: HTMLElement | null) => void;

/** Only the last one sent takes the focus. */
let sent = 0;

/** Tells whether the user has done anything from now on. */
function watchUser() {
  let touched = false;
  const events = ["wheel", "touchmove", "pointerdown", "keydown"];
  const mark = () => {
    touched = true;
    stop();
  };
  const stop = () => events.forEach((e) => window.removeEventListener(e, mark, true));
  // Not the event that is sending the form right now.
  setTimeout(() => events.forEach((e) => window.addEventListener(e, mark, { capture: true, passive: true })));
  return () => touched;
}

const ListContext = createContext<{ begin: (row: string, label: string, submitter: HTMLElement | null) => Done } | null>(null);
const ShownContext = createContext<readonly Shown[]>([]);

const CONTROLS = "button:not(:disabled), summary, a[href], select";
const rowsOf = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>("[data-row]")];
const rowOf = (root: HTMLElement, id: string) => rowsOf(root).find((row) => row.dataset.row === id);

const text = (shown: Shown) => {
  const { outcome, present, label } = shown;
  if ("failure" in outcome) {
    return outcome.failure === "signed-out"
      ? "Tu sesión ha caducado. Inicia sesión en otra pestaña y vuelve a pulsar el botón."
      : "No se sabe si se ha guardado: no ha llegado respuesta. Comprueba la conexión y recarga la página.";
  }
  // Away from its row, the outcome names it, unless it already does.
  const said = "ok" in outcome ? outcome.ok : outcome.error;
  return present || said.includes(label) ? said : `${label}: ${said}`;
};
const isOk = (outcome: Outcome) => "ok" in outcome;

function Note({ shown }: { shown: Shown }) {
  const signedOut = "failure" in shown.outcome && shown.outcome.failure === "signed-out";
  return (
    <p
      data-row-note
      className={`w-full basis-full rounded-lg border p-3 text-sm font-normal whitespace-normal wrap-anywhere text-foreground ${
        isOk(shown.outcome) ? "bg-muted" : "border-destructive/40 bg-destructive/10"
      }`}
    >
      {isOk(shown.outcome) ? "✓ " : "✗ "}
      {text(shown)}
      {signedOut && (
        <>
          {" "}
          <a href="/admin/login" target="_blank" rel="noopener" className="underline underline-offset-4">
            Iniciar sesión<span className="sr-only"> (se abre en otra pestaña)</span>
          </a>
        </>
      )}
    </p>
  );
}

type KeepProps = { stamp: string; root: RefObject<HTMLDivElement | null>; acted: Set<string>; children: ReactNode };
type Before = { scroll: number; rows: { id: string; top: number; bottom: number }[] };
type Correction = { acted: boolean; scroll: number; shift: () => number | null };

/** The lists drawn again in one commit. The page can only be put back once: by the one acted on. */
let corrections: Correction[] = [];

function keepPlace(correction: Correction) {
  // Once the whole commit is done, and still before painting: after a `dropStaleParams` the router takes the
  // answer for a new page and scrolls to the top.
  if (corrections.push(correction) > 1) return;
  queueMicrotask(() => {
    const all = corrections.sort((a, b) => Number(b.acted) - Number(a.acted));
    corrections = [];
    for (const { shift } of all) {
      const by = shift();
      if (by === null) continue;
      if (by !== 0) window.scrollBy({ top: by, behavior: "instant" });
      return;
    }
    // No row was in sight: only that jump is undone.
    const { scroll } = all[0];
    if (window.scrollY === 0 && scroll > 0) window.scrollTo({ top: scroll, behavior: "instant" });
  });
}

/**
 * Keeps a row where it was on screen when the server draws the list again. It reads the positions right before
 * the change (only a class can), so what the user has scrolled while waiting is not undone.
 */
class KeepInPlace extends Component<KeepProps> {
  getSnapshotBeforeUpdate(previous: KeepProps): Before | null {
    const { root, stamp } = this.props;
    if (previous.stamp === stamp || !root.current) return null;
    const rows = rowsOf(root.current).map((row) => {
      const { top, bottom } = row.getBoundingClientRect();
      return { id: row.dataset.row!, top, bottom };
    });
    // The correction is made here: the browser's own scroll anchoring would add to it.
    const { style } = document.documentElement;
    style.overflowAnchor = "none";
    requestAnimationFrame(() => requestAnimationFrame(() => (style.overflowAnchor = "")));
    return { scroll: window.scrollY, rows };
  }

  componentDidUpdate(_: KeepProps, __: unknown, before?: Before | null) {
    if (!before) return;
    const { root } = this.props;
    const acted = new Set(this.props.acted);
    keepPlace({
      acted: acted.size > 0,
      scroll: before.scroll,
      shift: () => {
        if (!root.current) return null;
        const present = new Set(rowsOf(root.current).map((row) => row.dataset.row!));
        const id = anchorRow(before.rows, present, window.innerHeight, acted);
        return id === null ? null : rowOf(root.current, id)!.getBoundingClientRect().top - before.rows.find((r) => r.id === id)!.top;
      },
    });
  }

  render() {
    return this.props.children;
  }
}

/** `stamp` changes with each render of the list on the server. `headingId`: its title, if no row is left. */
export function RowList({ stamp, headingId, children }: { stamp: string; headingId: string; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const live = useRef<HTMLParagraphElement>(null);
  const [answers, setAnswers] = useState<Settled[]>([]);
  const [shown, setShown] = useState<Shown[]>([]);
  /** Those of the last answers to arrive, to announce them. */
  const [fresh, setFresh] = useState<Shown[]>([]);
  /** Rows sent whose outcome is not on screen yet. */
  const [acted] = useState(() => new Set<string>());
  const latestStamp = useRef(stamp);
  useLayoutEffect(() => {
    latestStamp.current = stamp;
  });

  useEffect(() => {
    // Another action, here or elsewhere; with a row, its form is being corrected.
    const clear = (event: Event) => setShown((notes) => keptNotes(notes, (event as CustomEvent<string | null>).detail ?? undefined));
    window.addEventListener(ROW_ACTION_EVENT, clear);
    return () => window.removeEventListener(ROW_ACTION_EVENT, clear);
  }, []);

  const begin = useCallback(
    (id: string, label: string, submitter: HTMLElement | null): Done => {
      window.dispatchEvent(new Event(ROW_ACTION_EVENT));
      setShown((notes) => keptNotes(notes, id));
      const list = root.current!;
      const ids = rowsOf(list).map((row) => ({ id: row.dataset.row! }));
      acted.add(id);
      const pending: Pending = {
        row: id,
        place: placeOf([{ key: "", label: "", rows: ids }], id)!,
        label,
        submitter,
        element: rowOf(list, id)!,
        stamp: latestStamp.current,
        order: ++sent,
        touched: watchUser(),
      };
      // A later answer for the same row (one that came late) takes the place of the earlier one.
      return (outcome, redrawn, field = null) =>
        setAnswers((all) => [...all.filter((a) => a.order !== pending.order), { ...pending, outcome, redrawn, field }]);
    },
    [acted],
  );
  const [context] = useState(() => ({ begin }));

  // Before painting: the answers whose page has arrived are shown, and every note finds its row again.
  useLayoutEffect(() => {
    const ready = answers.filter((a) => !a.redrawn || a.stamp !== stamp);
    const ids = rowsOf(root.current!).map((row) => row.dataset.row!);
    const locate = (answer: Settled): Shown => ({ ...answer, present: ids.includes(answer.row), holder: noteHolder(ids, answer.place) });
    const arrived = ready.map(locate);
    setShown((notes) => [...notes.filter((n) => !arrived.some((a) => a.row === n.row)).map(locate), ...arrived]);
    if (arrived.length === 0) return;
    for (const a of arrived) acted.delete(a.row);
    setFresh(arrived);
    setAnswers((all) => all.filter((a) => !ready.includes(a)));
  }, [answers, stamp, acted]);

  useEffect(() => {
    if (fresh.length === 0) return;
    let frame = 0;
    let frames = 0;
    const said = fresh.map(text).join(" ");
    const last = fresh.find((n) => n.order === sent);
    const place = () => {
      const list = root.current!;
      if (last) {
        const row = last.holder ? rowOf(list, last.holder.row) : undefined;
        const submitter = last.present && last.submitter && row?.contains(last.submitter) ? last.submitter : null;
        // A confirmation closing keeps the focus, and a button still sending cannot take it.
        const busy = document.querySelector('[role="alertdialog"]') || submitter?.matches(":disabled");
        if (busy && frames++ < 60) return void (frame = requestAnimationFrame(place));
        const active = document.activeElement;
        // Only if the focus has not gone elsewhere while waiting.
        if (!active || active === document.body || active === last.submitter || last.element.contains(active)) {
          // A rejected value takes the focus to its field.
          const field = last.present && last.field && row?.contains(last.field) ? last.field : null;
          // Another row: the control it marks as the useful one (never a destructive one), or else its first one.
          const preferred = row?.matches("[data-row-focus]") ? row : row?.querySelector<HTMLElement>("[data-row-focus], a[data-edit]");
          let target = field ?? submitter ?? preferred ?? row?.querySelector<HTMLElement>(CONTROLS);
          if (!target) {
            target = document.getElementById(headingId);
            if (target) target.tabIndex = -1;
          }
          target?.focus({ preventScroll: true });
          // Nothing to do while it is already in sight, or if the user has gone to look at something else.
          if (!last.touched()) (row?.querySelector("[data-row-note]") ?? list.querySelector("[data-row-note]") ?? target)?.scrollIntoView({ block: "nearest", behavior: "instant" });
        }
      }
      if (live.current) live.current.textContent = said;
    };
    if (live.current) live.current.textContent = "";
    frame = requestAnimationFrame(place);
    return () => cancelAnimationFrame(frame);
  }, [fresh, headingId]);

  return (
    <ListContext value={context}>
      <ShownContext value={shown}>
        <div ref={root} className="contents">
          {shown.map((n) => !n.holder && <Note key={n.row} shown={n} />)}
          <KeepInPlace stamp={stamp} root={root} acted={acted}>
            {children}
          </KeepInPlace>
          <p ref={live} role="status" className="sr-only" />
        </div>
      </ShownContext>
    </ListContext>
  );
}

/**
 * What was done, if this row is the one to say it. `at`: which end of the row this is. `columns`: in a table,
 * where the note is a row of its own, as wide as the table, before or after that one.
 */
export function RowNote({ row, at, columns }: { row: string; at: NoteHolder["at"]; columns?: number }) {
  // Its own outcome and those of rows that are gone from next to it.
  const notes = useContext(ShownContext).filter((n) => n.holder?.row === row && n.holder.at === at);
  if (notes.length === 0) return null;
  const said = notes.map((n) => <Note key={n.row} shown={n} />);
  if (!columns) return <>{said}</>;
  return (
    <tr role="row" className={`max-xl:block ${at === "end" ? "border-b max-xl:-mt-2 max-xl:border-0" : ""}`}>
      <td role="cell" colSpan={columns} className="p-0 py-1 max-xl:block">
        <div className="flex flex-col gap-1">{said}</div>
      </td>
    </tr>
  );
}

type FormProps = Omit<ComponentProps<"form">, "action" | "onSubmit"> & {
  /** The action of the plain form, without JS. */
  action: (form: FormData) => Promise<void>;
  /** The same one, by name. */
  name: RowActionName;
  row: string;
  /** Name of the row, for the outcome once it is gone. */
  label: string;
};

/**
 * Sent from `onSubmit` with its own transition, so `useFormStatus` still shows it as sending and React does not
 * reset the fields.
 */
export function RowForm({ action, name, row, label, children, ...props }: FormProps) {
  const list = useContext(ListContext);
  const busy = useRef(false);
  return (
    <form
      {...props}
      action={action}
      // The browser is about to say what is missing: what was answered before is no longer about this.
      onInvalid={list ? () => window.dispatchEvent(new CustomEvent(ROW_ACTION_EVENT, { detail: row })) : undefined}
      onSubmit={
        list
          ? (event) => {
              event.preventDefault();
              if (busy.current) return;
              busy.current = true;
              const form = event.currentTarget;
              const data = new FormData(form);
              const done = list.begin(row, label, (event.nativeEvent as SubmitEvent).submitter);
              // The URL the answer is drawn for.
              const settle = dropStaleParams(row);
              const answered = (answer: RowAnswer) => {
                const wrong = "error" in answer ? errorField(answer.error) : undefined;
                done(answer, true, wrong ? form.querySelector<HTMLElement>(`[name="${wrong}"]`) : null);
              };
              startTransition(async () => {
                try {
                  const request = runRowAction(name, data);
                  request.then(settle, settle);
                  const answer = await withTimeout(request, ANSWER_LIMIT_MS);
                  if (!answer.late) answered(answer.value);
                  else {
                    done({ failure: "unknown" }, false);
                    // With several queued, one can just be slow: when it does answer, it counts.
                    request.then(answered, () => {});
                  }
                } catch (error) {
                  // The router is already leaving for the login.
                  if (!isRedirect(error)) done({ failure: (await isSignedOut()) ? "signed-out" : "unknown" }, false);
                } finally {
                  busy.current = false;
                }
              });
            }
          : undefined
      }
    >
      {children}
    </form>
  );
}
