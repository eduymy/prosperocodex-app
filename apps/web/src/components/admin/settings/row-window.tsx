"use client";

import Link from "next/link";
import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { EntryDialog } from "@/components/admin/firmware/entry-dialog";
import { EntryDialogContext, EntryDialogError, type SaveEntry } from "@/components/admin/firmware/entry-dialog-form";
import { ANSWER_LIMIT_MS, isPlainClick, isRedirect, isSignedOut, withTimeout } from "@/lib/admin/entry-dialog";
import { ROW_ACTION_EVENT } from "@/lib/admin/row-result";
import { dropStaleParams } from "@/lib/admin/stale-params";

const SAVE_UNKNOWN =
  "No se sabe si se ha guardado: no ha llegado respuesta. Lo que has escrito sigue aquí. Para comprobarlo, cierra la ventana y recarga la página.";
const SIGNED_OUT = (
  <>
    Tu sesión ha caducado.{" "}
    <a href="/admin/login" target="_blank" rel="noopener" className="underline underline-offset-4">
      Inicia sesión<span className="sr-only"> (se abre en otra pestaña)</span>
    </a>{" "}
    en otra pestaña y vuelve a guardar: lo que has escrito sigue aquí.
  </>
);

type Props = {
  /** Unique among the links of the page. */
  id: string;
  title: string;
  /** The same form on the page itself: without JS, or in another tab. */
  href: string;
  /** Changes with each render of the list: after saving, the redrawn one is waited for. */
  stamp: string;
  /** Classes of the link. */
  className: string;
  /** What the link says. */
  trigger: ReactNode;
  /**
   * What the window holds: an `EntryDialogForm` for saving and, for a type that can be
   * deleted, a `RowForm`.
   */
  children: ReactNode;
};

/**
 * SPEC033 / RF3, SPEC035 / RF6, SPEC031 — A link that opens its form in a window over the list. After saving the page does
 * not move: the focus goes back to the link, and the outcome is said next to it. A `RowForm` inside (delete)
 * closes the window as it is sent, and the list says what happened.
 */
export function RowWindow({ id, title, href, stamp, className, trigger, children }: Props) {
  const link = useRef<HTMLAnchorElement>(null);
  // Radix is fetched on the first click.
  const [Modal, setModal] = useState<typeof EntryDialog | null>(null);
  const [broken, setBroken] = useState(false);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<{ message: ReactNode; attempt: number } | null>(null);
  const dirty = useRef(false);
  const saved = useRef(false);
  const busy = useRef(false);
  // Answers of a window that has been closed are ignored.
  const session = useRef(0);
  const [placing, setPlacing] = useState<{ message: string; stamp: string } | null>(null);
  const [note, setNote] = useState("");

  const dismiss = useCallback(() => {
    session.current += 1;
    busy.current = false;
    setSaving(false);
    setOpen(false);
  }, []);
  const close = useCallback(() => {
    if (!busy.current) dismiss();
  }, [dismiss]);

  // Leaving the page takes the window with it.
  useLayoutEffect(() => dismiss, [dismiss]);

  useEffect(() => {
    // Another action of the page: one outcome at a time.
    const hush = () => setNote("");
    window.addEventListener(ROW_ACTION_EVENT, hush);
    return () => window.removeEventListener(ROW_ACTION_EVENT, hush);
  }, []);

  useEffect(() => {
    if (!placing || placing.stamp === stamp) return;
    let frame = 0;
    let frames = 0;
    // The window keeps the focus inside until it has closed.
    const place = () => {
      if (document.querySelector('[role="dialog"]') && frames++ < 60) return void (frame = requestAnimationFrame(place));
      link.current?.focus({ preventScroll: true });
      setNote(placing.message);
      // The row may have moved (a type with a new priority).
      frame = requestAnimationFrame(() => {
        link.current?.scrollIntoView({ block: "nearest", behavior: "instant" });
        setPlacing(null);
      });
    };
    frame = requestAnimationFrame(place);
    return () => cancelAnimationFrame(frame);
  }, [placing, stamp]);

  function load() {
    setNote("");
    session.current += 1;
    dirty.current = false;
    saved.current = false;
    setBroken(false);
    setError(null);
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
  }

  const submit = useCallback(
    async (save: SaveEntry, data: FormData) => {
      if (busy.current) return;
      busy.current = true;
      dirty.current = true;
      setSaving(true);
      const current = session.current;
      const settle = dropStaleParams(id);
      const report = (message: ReactNode) => setError((e) => ({ message, attempt: (e?.attempt ?? 0) + 1 }));
      const request = save(data).then(
        (result) => ({ result }),
        async (thrown: unknown) => ({ thrown, out: !isRedirect(thrown) && (await isSignedOut()) }),
      );
      void request.then(settle);
      const answered = (answer: Awaited<typeof request>) => {
        // The router is already leaving for the login.
        if ("thrown" in answer && isRedirect(answer.thrown)) return dismiss();
        if (!("result" in answer)) return report(answer.out ? SIGNED_OUT : SAVE_UNKNOWN);
        const { result } = answer;
        if (!result.saved) return report(result.error);
        saved.current = true;
        dismiss();
        window.dispatchEvent(new Event(ROW_ACTION_EVENT));
        setPlacing({ message: result.saved.name, stamp });
      };
      const first = await withTimeout(request, ANSWER_LIMIT_MS);
      if (session.current !== current) return;
      busy.current = false;
      setSaving(false);
      if (!first.late) return answered(first.value);
      report(SAVE_UNKNOWN);
      // If it arrives while the window is still open, it counts.
      const late = await request;
      if (session.current === current) answered(late);
    },
    [dismiss, id, stamp],
  );

  const context = useMemo(() => ({ submit, close, saving }), [submit, close, saving]);

  return (
    <>
      <Link
        ref={link}
        href={href}
        prefetch={false}
        aria-haspopup="dialog"
        data-row-focus
        className={className}
        onClick={(event) => {
          if (!isPlainClick(event)) return;
          event.preventDefault();
          load();
        }}
      >
        {trigger}
      </Link>
      {broken && (
        <span role="alert" className="w-full text-sm text-destructive">
          No se ha podido abrir la ventana. Comprueba la conexión y recarga la página.
        </span>
      )}
      {/* The same box as the outcome of a row action. */}
      <span role="status" className="order-last w-full basis-full rounded-lg border bg-muted p-3 text-sm font-normal wrap-anywhere empty:sr-only">
        {note ? `✓ ${note}` : null}
      </span>
      {Modal && (
        <Modal
          open={open}
          onClose={close}
          title={title}
          dirty={dirty}
          saving={saving}
          onReturnFocus={() => {
            if (!saved.current) link.current?.focus({ preventScroll: true });
          }}
        >
          <EntryDialogContext value={context}>
            {/* A form of a row, inside, has taken the send: the window gets out of the way of its outcome. */}
            <div className="@container flex flex-col" onInput={() => (dirty.current = true)} onSubmit={(event) => event.defaultPrevented && !busy.current && dismiss()}>
              {error && <EntryDialogError key={error.attempt} message={error.message} className="mt-3" />}
              <Suspense fallback={<p className="py-3 text-sm text-muted-foreground">Cargando…</p>}>{children}</Suspense>
            </div>
          </EntryDialogContext>
        </Modal>
      )}
    </>
  );
}
