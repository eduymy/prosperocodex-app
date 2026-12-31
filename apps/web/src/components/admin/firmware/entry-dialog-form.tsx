"use client";

import { Loader2 } from "lucide-react";
import { createContext, useContext, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

/** What the dialog actions return: the form to show, why it was rejected, or the name of what was saved. */
export type EditorResult = { form: ReactNode | null; error: ReactNode | null; saved?: { id: string; name: string } };
export type SaveEntry = (data: FormData) => Promise<EditorResult>;

export const EntryDialogContext = createContext<{
  submit: (save: SaveEntry, data: FormData) => void;
  close: () => void;
  /** While saving the window cannot be closed. */
  saving: boolean;
} | null>(null);

/**
 * SPEC029 / D6 — The entry form inside its dialog. It is sent from `onSubmit` and not with `action`: React
 * resets the fields of a form after its action, also when nothing was saved, and its pending state would
 * last as long as a request that never answers.
 */
export function EntryDialogForm({
  save,
  noValidate,
  children,
}: {
  save: SaveEntry;
  /** Every error comes from the server, so an old one never stays next to the browser's own. */
  noValidate?: boolean;
  children: ReactNode;
}) {
  const dialog = useContext(EntryDialogContext);
  return (
    <form
      noValidate={noValidate}
      // `grid-cols-1` lets the column shrink below the width of its inputs, with large text too.
      className="grid grid-cols-1 gap-3 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        dialog?.submit(save, new FormData(event.currentTarget));
      }}
    >
      {children}
    </form>
  );
}

// `aria-disabled` and not `disabled`: a disabled button loses the focus.
export function EntryDialogSubmit({ children }: { children: ReactNode }) {
  const saving = useContext(EntryDialogContext)?.saving ?? false;
  return (
    <Button type="submit" aria-disabled={saving} className="aria-disabled:opacity-50">
      {saving ? (
        <>
          <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden />
          Guardando…
        </>
      ) : (
        children
      )}
    </Button>
  );
}

// Stable, so it takes the focus once, when the message appears. React's `autoFocus` only works on form controls.
const focusOnMount = (element: HTMLElement | null) => element?.focus();

/** An error that is not about one field: it takes the focus, so it is read and seen. */
export function EntryDialogError({ message, className = "" }: { message: ReactNode; className?: string }) {
  return (
    <p ref={focusOnMount} role="alert" tabIndex={-1} className={`rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm wrap-anywhere ${className}`}>
      ✗ {message}
    </p>
  );
}

export function EntryDialogCancel() {
  const dialog = useContext(EntryDialogContext);
  return (
    <Button type="button" variant="outline" onClick={dialog?.close} aria-disabled={dialog?.saving} className="aria-disabled:opacity-50">
      Cancelar
    </Button>
  );
}
