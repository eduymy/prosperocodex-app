"use client";

import { useEffect, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/submit-button";

const boxes = (formId: string) => Array.from(document.querySelectorAll<HTMLInputElement>(`#${formId} input[type="checkbox"][name="item"]`));

const subscribe = (notify: () => void) => {
  document.addEventListener("change", notify);
  return () => document.removeEventListener("change", notify);
};

/**
 * SPEC029 / RF2 — Sticky bar of the list: counter, "Marcar todas" and "Sigue sin soporte". The rows stay
 * Server Components: the DOM is the source of truth. Without JS the count is unknown and the server
 * validates. `limit`: most entries one batch takes.
 */
export function UnsupportedBar({ formId, rowCount, limit }: { formId: string; rowCount: number; limit: number }) {
  const selected = useSyncExternalStore(
    subscribe,
    () => boxes(formId).filter((b) => b.checked).length,
    () => null,
  );

  // Enter on a checkbox must not decide anything by surprise.
  useEffect(() => {
    const stop = (e: KeyboardEvent) => {
      if (e.key === "Enter" && e.target instanceof HTMLInputElement && e.target.form?.id === formId) e.preventDefault();
    };
    document.addEventListener("keydown", stop);
    return () => document.removeEventListener("keydown", stop);
  }, [formId]);

  function toggleAll() {
    const all = boxes(formId);
    const check = selected === 0;
    all.forEach((box, i) => (box.checked = check && i < limit));
    all[0]?.dispatchEvent(new Event("change", { bubbles: true }));
  }

  return (
    <div className="sticky bottom-2 z-30 flex flex-wrap items-center gap-2 rounded-xl border bg-card p-2 text-card-foreground shadow-lg sm:bottom-4 sm:p-3">
      {/* Under 360px the count is only read out (the button carries it), so the bar stays in one row. */}
      <p className="text-sm font-medium tabular-nums max-[360px]:sr-only" aria-live="polite">
        {selected ?? 0} de {rowCount}
        <span className="max-sm:sr-only"> seleccionadas</span>
      </p>
      {selected !== null && (
        <Button type="button" variant="outline" size="sm" onClick={toggleAll}>
          {selected === 0 ? "Marcar todas" : "Desmarcar"}
        </Button>
      )}
      <div className="ml-auto">
        <SubmitButton name="op" value="keep" pendingText="Guardando…">Sigue sin soporte{selected ? ` (${selected})` : ""}</SubmitButton>
      </div>
    </div>
  );
}
