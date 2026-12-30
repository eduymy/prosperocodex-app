"use client";

import Link from "next/link";
import { Fragment, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { openEntryEditor } from "@/app/admin/actions/firmware";
import { EntryDialogCancel, EntryDialogContext, EntryDialogError, type EditorResult, type SaveEntry } from "@/components/admin/firmware/entry-dialog-form";
import { useSavedName, useSavedRows } from "@/components/admin/saved-rows";
import type { EntryDialog } from "@/components/admin/firmware/entry-dialog";
import { ANSWER_LIMIT_MS, isPlainClick, isRedirect, isSignedOut, savedMessage, withTimeout } from "@/lib/admin/entry-dialog";
import { ROW_ACTION_EVENT } from "@/lib/admin/row-result";
import { dropStaleParams } from "@/lib/admin/stale-params";

const LOAD_FAILED = "No se ha podido cargar la entrada. Comprueba la conexión, cierra la ventana e inténtalo de nuevo. Si sigue igual, recarga la página.";
// Without an answer nobody knows whether it was saved: it does not say that it was not.
const SAVE_UNKNOWN =
  "No se sabe si se ha guardado: no ha llegado respuesta. Lo que has escrito sigue aquí. Para comprobarlo, cierra la ventana y recarga la página; revisa también la conexión y que sigues con la sesión iniciada.";

/** What was typed stays: the session can be opened again in another tab. */
const signedOut = (then: string) => (
  <>
    Tu sesión ha caducado.{" "}
    <a href="/admin/login" target="_blank" rel="noopener" className="underline underline-offset-4">
      Inicia sesión<span className="sr-only"> (se abre en otra pestaña)</span>
    </a>{" "}
    {then}
  </>
);
const LOAD_SIGNED_OUT = signedOut("en otra pestaña, cierra esta ventana e inténtalo de nuevo.");
const saveSignedOut = (button: string) => signedOut(`en otra pestaña y vuelve a pulsar «${button}»: lo que has escrito sigue aquí.`);
/** Sent to the edit link of a saved entry, which says the outcome next to itself. */
const SAVED_EVENT = "entry-saved";

/** `version` changes with each new form; `attempt`, with each answer. */
type Content = EditorResult & { version: number; attempt: number };
const EMPTY: Content = { form: null, error: null, version: 0, attempt: 0 };

type Props = {
  /** Entry the link edits; for a new one, whatever it starts from, or empty. */
  id: string;
  /** Name in the title of the window. */
  name: string;
  /**
   * The same form on its own page: without JS, or in another tab. Its params say what the window shows and
   * where saving goes back to.
   */
  href: string;
  /** The link adds an entry. */
  creates?: boolean;
  /** Changes with each render of the matrix: a saved row is looked for once it has been redrawn. */
  stamp?: string;
  className?: string;
  children: ReactNode;
};

/**
 * SPEC029 / D6, SPEC031 / RF1 — Link to the form of a matrix entry that, with JS, opens it in a window over the
 * current page. The form is the one of the matrix, rendered by the server and fetched on each opening. Outside
 * a `SavedRows` list, after saving the focus goes to the link of that entry, which says the outcome; a queue
 * moves on instead and its screen places the focus.
 */
export function EntryEditLink({ id, name, href, creates = false, stamp, className, children }: Props) {
  // Inside a `SavedRows` list, the list says the outcome and places the focus.
  const rows = useSavedRows();
  const savedName = useSavedName();
  const link = useRef<HTMLAnchorElement>(null);
  // Radix is fetched on the first click. Not with `next/dynamic`: a failed download would take the page down.
  const [Modal, setModal] = useState<typeof EntryDialog | null>(null);
  const [broken, setBroken] = useState(false);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [content, setContent] = useState(EMPTY);
  const dirty = useRef(false);
  const saved = useRef(false);
  const busy = useRef(false);
  // Answers of a closed window, or of an earlier send, are ignored.
  const session = useRef(0);
  const sends = useRef(0);
  const forms = useRef(0);
  const pending = useRef<((name: string | null) => void) | null>(null);
  const [note, setNote] = useState("");
  const [placing, setPlacing] = useState<{ id: string; message: string; stamp?: string } | null>(null);

  const dismiss = useCallback(() => {
    session.current += 1;
    busy.current = false;
    pending.current?.(null);
    pending.current = null;
    setSaving(false);
    setOpen(false);
  }, []);
  const close = useCallback(() => {
    if (!busy.current) dismiss();
  }, [dismiss]);

  // Leaving the page (also with "Atrás", which only hides it) takes the window with it.
  useLayoutEffect(() => dismiss, [dismiss]);

  useEffect(() => {
    const element = link.current;
    const say = (event: Event) => setNote((event as CustomEvent<string>).detail);
    // Another row has been saved: one outcome at a time.
    const hush = () => setNote("");
    element?.addEventListener(SAVED_EVENT, say);
    window.addEventListener(ROW_ACTION_EVENT, hush);
    return () => {
      window.removeEventListener(ROW_ACTION_EVENT, hush);
      element?.removeEventListener(SAVED_EVENT, say);
      setNote("");
    };
  }, []);

  useEffect(() => {
    // In the matrix the saved row may be new or have moved: wait for the redrawn one.
    if (!placing || (placing.stamp !== undefined && placing.stamp === stamp)) return;
    let frame = 0;
    let frames = 0;
    // The window keeps the focus inside until it has closed.
    const place = () => {
      if (document.querySelector('[role="dialog"]') && frames++ < 60) return void (frame = requestAnimationFrame(place));
      // Routes kept hidden by the router may hold the same entry: only a rendered link counts.
      const target = [...document.querySelectorAll<HTMLElement>(`a[data-edit="${CSS.escape(placing.id)}"]`)].find((el) => el.getClientRects().length > 0);
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: creates ? "center" : "nearest", behavior: "instant" });
      target?.dispatchEvent(new CustomEvent(SAVED_EVENT, { detail: placing.message }));
      setPlacing(null);
    };
    frame = requestAnimationFrame(place);
    return () => cancelAnimationFrame(frame);
  }, [creates, placing, stamp]);

  async function load() {
    setNote("");
    const current = ++session.current;
    dirty.current = false;
    saved.current = false;
    setBroken(false);
    setContent(EMPTY);
    setOpen(true);
    if (!Modal) {
      import("@/components/admin/firmware/entry-dialog").then(
        (m) => setModal(() => m.EntryDialog),
        () => {
          dismiss();
          setBroken(true);
        },
      );
    }
    const failed = { form: null, error: LOAD_FAILED, version: 0, attempt: 1 };
    try {
      const answer = await withTimeout(openEntryEditor(href), ANSWER_LIMIT_MS);
      if (session.current !== current) return;
      setContent(answer.late ? failed : { ...answer.value, version: ++forms.current, attempt: 1 });
    } catch (error) {
      if (isRedirect(error)) return dismiss();
      const out = await isSignedOut();
      if (session.current === current) setContent(out ? { ...failed, error: LOAD_SIGNED_OUT } : failed);
    }
  }

  const submit = useCallback(
    async (save: SaveEntry, data: FormData) => {
      if (busy.current) return;
      busy.current = true;
      dirty.current = true;
      setSaving(true);
      const current = session.current;
      const send = ++sends.current;
      const report = rows?.capture(id, link.current) ?? null;
      const settle = dropStaleParams(id);
      pending.current = report;
      const isCurrent = () => session.current === current && sends.current === send;

      // What was typed stays on screen whatever the answer is.
      const show = (result: EditorResult) => {
        const version = result.form ? ++forms.current : null;
        setContent((c) => ({
          form: result.form ?? c.form,
          error: result.form ? null : result.error,
          version: version ?? c.version,
          attempt: c.attempt + 1,
        }));
      };
      const answered = (answer: { result: EditorResult } | { error: unknown; out: boolean }) => {
        // The router is already leaving: a queue that moves on, or the login when signed out. The focus is not
        // taken back to the link.
        if ("error" in answer && isRedirect(answer.error)) {
          saved.current = true;
          return dismiss();
        }
        const result: EditorResult =
          "result" in answer ? answer.result : { form: null, error: answer.out ? saveSignedOut(creates ? "Crear entrada" : "Guardar cambios") : SAVE_UNKNOWN };
        pending.current = null;
        report?.(result.saved?.name ?? null);
        // Saved: the answer brings the updated page too, without navigating.
        if (result.saved) {
          saved.current = true;
          dismiss();
          if (!rows) window.dispatchEvent(new Event(ROW_ACTION_EVENT));
          if (!rows) setPlacing({ id: result.saved.id, message: savedMessage(creates, result.saved.name), stamp });
        } else show(result);
      };

      const request = save(data).then(
        (result) => ({ result }),
        async (error: unknown) => ({ error, out: !isRedirect(error) && (await isSignedOut()) }),
      );
      void request.then(settle);
      const first = await withTimeout(request, ANSWER_LIMIT_MS);
      if (!isCurrent()) return;
      busy.current = false;
      setSaving(false);
      if (!first.late) return answered(first.value);
      show({ form: null, error: SAVE_UNKNOWN });
      // If it arrives while the window is still open, it counts.
      const late = await request;
      if (isCurrent()) answered(late);
    },
    [creates, dismiss, id, rows, stamp],
  );

  const context = useMemo(() => ({ submit, close, saving }), [submit, close, saving]);

  // After a save, the list, the queue or `placing` put the focus where it belongs.
  function returnFocus() {
    if (!saved.current) link.current?.focus({ preventScroll: true });
  }

  const cancel = (
    <div className="flex justify-end py-3">
      <EntryDialogCancel />
    </div>
  );
  const waiting = (
    <>
      <p role="status" className="pt-3 text-sm text-muted-foreground">
        Cargando…
      </p>
      {cancel}
    </>
  );

  return (
    <>
      <Link
        ref={link}
        href={href}
        prefetch={false}
        aria-haspopup="dialog"
        data-edit={id}
        className={className}
        onClick={(event) => {
          if (!isPlainClick(event)) return;
          event.preventDefault();
          void load();
        }}
      >
        {children}
        {savedName && <span className="sr-only"> {savedName}</span>}
      </Link>
      {broken && (
        <span role="alert" className="w-full text-sm text-destructive">
          No se ha podido abrir la ventana. Comprueba la conexión y recarga la página, o{" "}
          <a href={href} target="_blank" rel="noopener" className="underline underline-offset-4">
            {creates ? "ábrela" : "edita"} en otra pestaña<span className="sr-only"> {savedName ?? name}</span>
          </a>
          .
        </span>
      )}
      {/* The same box as the outcome of a row action. */}
      {!rows && (
        <span data-saved-note role="status" className="order-last w-full rounded-lg border bg-muted p-3 text-sm font-normal whitespace-normal wrap-anywhere text-foreground empty:sr-only">
          {note ? `✓ ${note}` : null}
        </span>
      )}
      {Modal && (
        <Modal open={open} onClose={close} title={creates ? `Nueva entrada${name ? `: ${name}` : ""}` : `Editar ${savedName ?? name}`} dirty={dirty} saving={saving} onReturnFocus={returnFocus}>
          <EntryDialogContext value={context}>
            <div
              className="flex flex-col gap-3"
              onInput={() => (dirty.current = true)}
            >
              {content.error && <EntryDialogError key={content.attempt} message={content.error} className="mt-3" />}
              {/*
               * The answer of the action may still need the code of a client component. Without this boundary
               * it would suspend the whole page, and hiding the list closes its windows.
               */}
              <Suspense fallback={waiting}>
                {content.form ? (
                  // A new form for each answer: uncontrolled fields ignore a new `defaultValue`. It is not
                  // remounted when only the error changes (a failed request keeps what was typed).
                  <Fragment key={content.version}>{content.form}</Fragment>
                ) : content.error ? (
                  cancel
                ) : (
                  waiting
                )}
              </Suspense>
            </div>
          </EntryDialogContext>
        </Modal>
      )}
    </>
  );
}
