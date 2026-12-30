import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { IGNORE_REASONS, OTHER_REASON } from "@/lib/admin/candidate-review";

/**
 * The frequent reasons of the queue plus "Otro", whose text shows with CSS (works without JS). In the bar
 * (no `name`) the labels sit beside their field and are only read out on a phone.
 */
export function IgnoreReason({ id, chosen, other, name }: { id: string; chosen?: string; other?: string; name?: string }) {
  const suffix = name ? <span className="sr-only"> de {name}</span> : null;
  const field = name ? "flex w-full max-w-xs flex-col gap-1" : "flex w-full items-center gap-2 sm:w-auto";
  const label = name ? "text-xs" : "text-xs max-sm:sr-only";
  return (
    <div className={`group/reason flex min-w-0 flex-1 flex-wrap items-end gap-2 ${name ? "basis-48" : "basis-32"}`}>
      <div className={field}>
        <Label htmlFor={`${id}-reason`} className={label}>
          Motivo para ignorar{suffix}
        </Label>
        <NativeSelect id={`${id}-reason`} name="reason_choice" defaultValue={chosen ?? ""} required={!!name} size="sm" className={name ? "w-full" : "w-full sm:w-64"}>
          <NativeSelectOption value="">{name ? "Elige un motivo…" : "Motivo para ignorar…"}</NativeSelectOption>
          {IGNORE_REASONS.map((reason) => (
            <NativeSelectOption key={reason} value={reason}>
              {reason}
            </NativeSelectOption>
          ))}
          <NativeSelectOption value={OTHER_REASON} data-other>
            Otro
          </NativeSelectOption>
        </NativeSelect>
      </div>
      <div className={`hidden group-has-[[data-other]:checked]/reason:flex ${name ? "w-full max-w-xs flex-col gap-1" : "w-full items-center gap-2 sm:w-64"}`}>
        <Label htmlFor={`${id}-other`} className={`${label} shrink-0`}>
          Otro motivo{suffix}
        </Label>
        <Input id={`${id}-other`} name="reason_other" defaultValue={other} maxLength={300} placeholder={name ? undefined : "Escribe el motivo"} className="h-7" />
      </div>
    </div>
  );
}
