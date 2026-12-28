import { FieldError, invalidProps } from "@/components/admin/review/field-error";
import type { ReviewContext } from "@/components/admin/review/queue";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SubmitButton } from "@/components/ui/submit-button";

/** Dismissal with its mandatory reason. It is reversible ("Deshacer" and Descartes), so it asks no confirmation. */
export function DismissForm({
  action,
  ctx,
  fields,
  itemLabel,
  placeholder,
  note,
}: {
  action: (form: FormData) => Promise<void>;
  ctx: ReviewContext;
  fields: Record<string, string>;
  /** Completes "Descartar …" for screen readers. */
  itemLabel: string;
  placeholder: string;
  note?: string;
}) {
  const reason = ctx.draft?.field === "reason" ? (ctx.draft.values?.reason?.[0] ?? "") : "";
  return (
    <form key={reason} action={action} className="flex flex-col gap-2 border-t pt-4">
      <input type="hidden" name="queue" value={ctx.queue} />
      <input type="hidden" name="return_to" value={ctx.returnTo} />
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <div className="flex flex-wrap items-end gap-2">
        <div data-field className="flex w-full flex-col gap-1.5 sm:w-80">
          <Label className="flex-col items-start gap-1.5 leading-snug [&>*]:w-full">
            Motivo del descarte
            <Input name="reason" defaultValue={reason} maxLength={300} required placeholder={placeholder} {...invalidProps(ctx, "reason")} />
          </Label>
          <FieldError ctx={ctx} name="reason" />
        </div>
        <SubmitButton variant="outline" pendingText="Descartando…">
          Descartar<span className="sr-only"> {itemLabel}</span>
        </SubmitButton>
      </div>
      {note && <p className="text-muted-foreground">{note}</p>}
    </form>
  );
}
