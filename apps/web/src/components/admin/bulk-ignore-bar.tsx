"use client";

import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ReactNode } from "react";
import { SubmitButton } from "@/components/ui/submit-button";

type Props = {
  /** `id` of this form; the row checkboxes (native, `name="id"`) point to it with `form={formId}`. */
  formId: string;
  action: (form: FormData) => void | Promise<void>;
  returnTo: string;
  /** Rows on the page (also makes the bar recount after the list changes). */
  rowCount: number;
  /** The reason field, rendered on the server so its code does not travel with this island. */
  children: ReactNode;
};

const boxes = (formId: string) =>
  Array.from(document.querySelectorAll<HTMLInputElement>(`input[type="checkbox"][form="${formId}"]`));

const subscribe = (notify: () => void) => {
  document.addEventListener("change", notify);
  return () => document.removeEventListener("change", notify);
};

/**
 * SPEC012 / RF7 — Sticky bulk bar of the pending candidates (/admin/repos): selected counter, select all, reason and the
 * submit button, always on screen while the list is scrolled. The rows stay Server Components: the
 * bar only counts their checkboxes (the DOM is the source of truth) through a change listener.
 * Without JS the count is unknown (`null`): the button stays enabled and the server validates.
 */
export function BulkIgnoreBar({ formId, action, returnTo, rowCount, children }: Props) {
  const count = useSyncExternalStore(
    subscribe,
    () => boxes(formId).filter((b) => b.checked).length,
    () => null,
  );
  const selected = count ?? 0;

  function toggleAll() {
    const all = boxes(formId);
    const check = selected < all.length;
    for (const box of all) {
      box.checked = check;
      box.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }

  return (
    <form
      id={formId}
      action={action}
      className="sticky bottom-4 z-30 flex flex-wrap items-end gap-x-3 gap-y-2 rounded-xl border bg-card p-2.5 sm:p-3 text-card-foreground shadow-lg"
    >
      <input type="hidden" name="return_to" value={returnTo} />
      <div className="flex items-center gap-2">
        <p className="text-sm font-medium" aria-live="polite">
          {selected} de {rowCount} seleccionados
        </p>
        <Button type="button" variant="outline" size="sm" onClick={toggleAll}>
          {selected < rowCount ? "Seleccionar todos" : "Quitar selección"}
        </Button>
      </div>
      {/* Reason: only once something is selected (or while the count is unknown, i.e. without JS). */}
      <div className={cn("min-w-0 flex-1 basis-36", count === 0 && "hidden")}>{children}</div>
      <p id={`${formId}-hint`} className="sr-only">
        Marca al menos un repositorio y escribe un motivo.
      </p>
      <SubmitButton aria-describedby={`${formId}-hint`} disabled={count === 0} pendingText="Ignorando…">
        {/* One flex item: the button's gap would double the space. */}
        <span>
          Ignorar<span className="sr-only sm:not-sr-only"> seleccionados</span>
          {selected > 0 ? ` (${selected})` : ""}
        </span>
      </SubmitButton>
    </form>
  );
}
