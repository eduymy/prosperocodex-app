"use client";

import { Loader2 } from "lucide-react";
import { useSyncExternalStore, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";

type Props = {
  /** `id` of the form that wraps the rows and this bar. */
  formId: string;
  /** Rows with a checkbox on the page (also makes the bar recount after the list changes). */
  rowCount: number;
  /** The ignore reason, rendered on the server so its code does not travel with this island. */
  children: ReactNode;
};

const boxes = (formId: string) =>
  Array.from(document.querySelectorAll<HTMLInputElement>(`#${formId} input[type="checkbox"][name="id"]`));

/** What the bar says about the ticked rows, as a string so React can compare it. */
function snapshot(formId: string) {
  const ticked = boxes(formId).filter((b) => b.checked);
  return JSON.stringify({
    selected: ticked.length,
    missing: ticked.filter((b) => !document.querySelector<HTMLSelectElement>(`#cat-${b.value}`)?.value).map((b) => b.dataset.name),
    lures: ticked.filter((b) => b.dataset.lure).map((b) => b.dataset.name),
  });
}

const subscribe = (notify: () => void) => {
  document.addEventListener("change", notify);
  return () => document.removeEventListener("change", notify);
};

/** `name="op"` travels with the button that sends the form, also without JS. */
function Decision({ op, pendingText, children, ...props }: { op: "approve" | "ignore"; pendingText: string; children: ReactNode; variant?: "outline" }) {
  const { pending, data } = useFormStatus();
  const sending = pending && data?.get("op") === op;
  return (
    <Button type="submit" name="op" value={op} disabled={pending} aria-busy={sending} {...props}>
      {sending ? (
        <>
          <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden />
          <span role="status">{pendingText}</span>
        </>
      ) : (
        children
      )}
    </Button>
  );
}

/**
 * SPEC030 / D3 — Sticky bar of the bulk lists: counter, "select the page", ignore reason and the two
 * decisions. The rows stay Server Components: the DOM is the source of truth, read on every change.
 * Without JS the count is unknown: everything is shown and the server validates. Possible lures are
 * left out of "select the page" and have to be ticked one by one.
 */
export function BatchBar({ formId, rowCount, children }: Props) {
  const raw = useSyncExternalStore(
    subscribe,
    () => snapshot(formId),
    () => null,
  );
  const state = raw === null ? null : (JSON.parse(raw) as { selected: number; missing: string[]; lures: string[] });
  const selected = state?.selected ?? 0;
  const none = state !== null && selected === 0;

  function toggleAll() {
    const all = boxes(formId);
    // Same condition as the label: with nothing ticked it selects, otherwise it clears.
    const check = selected === 0;
    for (const box of all) box.checked = check && !box.dataset.lure;
    all[0]?.dispatchEvent(new Event("change", { bubbles: true }));
  }

  // Only the repo name: the bar has to stay short on a phone.
  const names = (list: string[]) => list.map((n) => n.split("/")[1] ?? n).join(", ");

  return (
    <div className="sticky bottom-2 z-30 flex flex-col gap-2 rounded-xl border bg-card p-2 text-card-foreground shadow-lg sm:bottom-4 sm:p-3">
      {/* Implicit submission (Enter in a field or a checkbox) takes the first submit button of the form:
          it must never approve. */}
      <button type="submit" name="op" value="ignore" tabIndex={-1} aria-hidden="true" className="hidden" />
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-medium tabular-nums" aria-live="polite">
          {selected} de {rowCount}
          <span className="max-sm:sr-only"> seleccionados</span>
        </p>
        {state !== null && (
          <Button type="button" variant="outline" size="sm" onClick={toggleAll}>
            {selected === 0 ? "Marcar página" : "Desmarcar"}
          </Button>
        )}
        {/* Only once something is ticked. */}
        <div className={none ? "hidden" : "ml-auto"}>
          <Decision op="approve" pendingText="Aprobando…">
            Aprobar{selected > 0 ? ` (${selected})` : ""}
          </Decision>
        </div>
      </div>
      {/* Clamped, not scrolled: the whole text stays readable by screen readers. */}
      <div aria-live="polite" className="flex flex-col gap-0.5 text-xs break-words empty:hidden">
        {state && state.missing.length > 0 && <p className="line-clamp-2">Sin categoría, no se aprobarán: {names(state.missing)}.</p>}
        {state && state.lures.length > 0 && (
          <p className="line-clamp-2 font-medium text-warning-foreground">Atención, posibles cebos marcados: {names(state.lures)}.</p>
        )}
      </div>
      <div className={none ? "hidden" : "flex flex-wrap items-center gap-2"}>
        {children}
        <Decision op="ignore" variant="outline" pendingText="Ignorando…">
          Ignorar{selected > 0 ? ` (${selected})` : ""}
        </Decision>
      </div>
    </div>
  );
}
