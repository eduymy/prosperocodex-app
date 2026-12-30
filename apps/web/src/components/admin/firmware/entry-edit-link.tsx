"use client";

import Link from "next/link";
import { Fragment, Suspense, useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { openEntryEditor } from "@/app/admin/actions/firmware";
import { EntryDialogCancel, EntryDialogContext, EntryDialogError, type EditorResult, type SaveEntry } from "@/components/admin/firmware/entry-dialog-form";
import { useSavedName, useSavedRows } from "@/components/admin/saved-rows";
import type { EntryDialog } from "@/components/admin/firmware/entry-dialog";
import { ANSWER_LIMIT_MS, isPlainClick, isRedirect, isSignedOut, withTimeout } from "@/lib/admin/entry-dialog";
import type { ReturnSlug } from "@/lib/admin/review";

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
const SAVE_SIGNED_OUT = signedOut("en otra pestaña y vuelve a pulsar «Guardar cambios»: lo que has escrito sigue aquí.");

/** `version` changes with each new form; `attempt`, with each answer. */
type Content = EditorResult & { version: number; attempt: number };
const EMPTY: Content = { form: null, error: null, version: 0, attempt: 0 };

type Props = {
  id: string;
  name: string;
  /** Where the edit comes from and goes back to; `queue: null` for the matrix. */
  queue: ReturnSlug | null;
  returnTo: string;
  /** The same edit on its own page: without JS, or in another tab. */
  href: string;
  className?: string;
  children: ReactNode;
};

/**
 * SPEC029 / D6 — Link to the edit of a matrix entry that, with JS, opens it in a window over the current
 * page. The form is the one of the matrix, rendered by the server and fetched on each opening.
 */
export function EntryEditLink({ id, name, queue, returnTo, href, className, children }: Props) {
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

  async function load() {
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
      const answer = await withTimeout(openEntryEditor(id, queue, returnTo), ANSWER_LIMIT_MS);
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
        // Signed out: the router is already leaving for the login.
        if ("error" in answer && isRedirect(answer.error)) return dismiss();
        const result: EditorResult = "result" in answer ? answer.result : { form: null, error: answer.out ? SAVE_SIGNED_OUT : SAVE_UNKNOWN };
        pending.current = null;
        report?.(result.saved?.name ?? null);
        // Saved: the answer brings the updated page too, without navigating.
        if (result.saved) {
          saved.current = true;
          dismiss();
        } else show(result);
      };

      const request = save(data).then(
        (result) => ({ result }),
        async (error: unknown) => ({ error, out: !isRedirect(error) && (await isSignedOut()) }),
      );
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
    [dismiss, id, rows],
  );

  const context = useMemo(() => ({ submit, close, saving }), [submit, close, saving]);

  function returnFocus() {
    if (!(saved.current && rows)) link.current?.focus({ preventScroll: true });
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
            edita en otra pestaña<span className="sr-only"> {savedName ?? name}</span>
          </a>
          .
        </span>
      )}
      {Modal && (
        <Modal open={open} onClose={close} title={`Editar ${savedName ?? name}`} dirty={dirty} saving={saving} onReturnFocus={returnFocus}>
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
