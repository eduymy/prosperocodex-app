"use client";

import { Loader2 } from "lucide-react";
import { useContext, useState } from "react";
import { saveAlertSummaryInWindow } from "@/app/admin/actions/settings";
import { EntryDialogCancel, EntryDialogContext, EntryDialogForm } from "@/components/admin/firmware/entry-dialog-form";
import { RowWindow } from "@/components/admin/settings/row-window";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SUMMARY_MAX, type AlertSummary } from "@/lib/admin/alert-summaries";

type Props = {
  /** Unique among the links of the page. */
  id: string;
  alertTitle: string;
  summary: AlertSummary;
  href: string;
  stamp: string;
  className: string;
};

/**
 * SPEC035 / RF6 — The button of an alert and the window of its sentence. A client component: the list sends
 * only the data of each row, and the form is built when its window opens.
 */
export function AlertSummaryWindow({ id, alertTitle, summary, href, stamp, className }: Props) {
  return (
    <RowWindow
      id={id}
      title={`Descripción de «${alertTitle}»`}
      href={href}
      stamp={stamp}
      className={className}
      trigger={
        <>
          Editar descripción<span className="sr-only"> de {alertTitle}</span>
        </>
      }
    >
      <SummaryForm summary={summary} />
    </RowWindow>
  );
}

function SummaryForm({ summary: { kind, subjectKey, manual, ai, shared } }: { summary: AlertSummary }) {
  const dialog = useContext(EntryDialogContext);
  const saving = dialog?.saving ?? false;
  /** Which of the two buttons is sending. */
  const [reverting, setReverting] = useState(false);
  const spinner = <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden />;

  function revert() {
    setReverting(true);
    const data = new FormData();
    data.set("kind", kind);
    data.set("subject_key", subjectKey);
    data.set("op", "auto");
    dialog?.submit(saveAlertSummaryInWindow, data);
  }

  return (
    <EntryDialogForm save={saveAlertSummaryInWindow} noValidate>
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="subject_key" value={subjectKey} />
      <div className="flex min-w-0 flex-col gap-1.5 pt-3 sm:col-span-2">
        {shared > 1 && <p className="rounded-lg border bg-muted p-3 text-sm">Esta frase la comparten {shared} alertas activas: cambian todas.</p>}
        <Label htmlFor="summary">Descripción</Label>
        <Textarea
          id="summary"
          name="summary"
          rows={3}
          // As tall as the sentence, so none of it is hidden while it is being checked.
          className="field-sizing-content"
          maxLength={SUMMARY_MAX}
          defaultValue={manual ?? ai ?? ""}
          aria-describedby="summary-help"
          onKeyDown={(event) => {
            // One line: Enter saves, as in a text input.
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            event.preventDefault();
            setReverting(false);
            event.currentTarget.form?.requestSubmit();
          }}
        />
        <p id="summary-help" className="text-xs text-muted-foreground">
          Una frase en una sola línea, de {SUMMARY_MAX} caracteres como máximo, sin enlaces ni HTML. Al guardarla queda escrita a mano.
        </p>
        {manual !== null && (
          <p className="text-sm wrap-anywhere text-muted-foreground">
            {ai !== null ? <>Automática: «{ai}»</> : "Todavía no hay frase automática."}
          </p>
        )}
      </div>
      <div className="sticky bottom-0 -mx-4 flex flex-wrap gap-2 border-t bg-popover px-4 py-3 sm:col-span-2 @max-[14rem]:static [&>*]:h-auto [&>*]:min-h-8 [&>*]:max-w-full [&>*]:whitespace-normal">
        {/* `aria-disabled` and not `disabled`: a disabled button loses the focus. */}
        <Button type="submit" aria-disabled={saving} className="aria-disabled:opacity-50" onClick={() => setReverting(false)}>
          {saving && !reverting && spinner}
          {saving && !reverting ? "Guardando…" : "Guardar"}
        </Button>
        {manual !== null && (
          <Button type="button" variant="outline" aria-disabled={saving} className="aria-disabled:opacity-50" onClick={revert}>
            {saving && reverting && spinner}
            {saving && reverting ? "Volviendo…" : "Volver a la automática"}
          </Button>
        )}
        <EntryDialogCancel />
      </div>
    </EntryDialogForm>
  );
}
