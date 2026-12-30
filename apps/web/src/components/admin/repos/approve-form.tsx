import { approveCandidate } from "@/app/admin/actions/repos";
import type { Candidate } from "@/components/admin/repos/candidate-data";
import type { RowContext } from "@/components/admin/repos/candidate-list";
import { RowForm } from "@/components/admin/row-actions";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { SubmitButton } from "@/components/ui/submit-button";
import { preselectedSlug, suggestionText } from "@/lib/category-suggestion";

/** SPEC006 / RF13 — Approve a candidate with a category (ignored and held sensitive). */
export function ApproveForm({ c, here, match, categoryOptions, expected }: { c: Candidate; expected?: Candidate["state"] } & RowContext) {
  const suggestion = suggestionText(match);
  const offered = categoryOptions.map((o) => o.slug);
  return (
    <RowForm action={approveCandidate} name="approveCandidate" row={c.id} label={c.full_name} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="id" value={c.id} />
      <input type="hidden" name="return_to" value={here} />
      {/* The state it has to still be in: a sensitive one is not approved over someone else's decision. */}
      {expected && <input type="hidden" name="expected_state" value={expected} />}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`cat-${c.id}`} className="text-xs">
          Categoría
        </Label>
        <NativeSelect
          id={`cat-${c.id}`}
          aria-label={`Categoría de ${c.full_name}`}
          aria-describedby={suggestion ? `cat-hint-${c.id}` : undefined}
          name="category"
          defaultValue={preselectedSlug(match, offered)}
          required
          size="sm"
        >
          <NativeSelectOption value="" disabled>
            Elige…
          </NativeSelectOption>
          {categoryOptions.map((cat) => (
            <NativeSelectOption key={cat.slug} value={cat.slug}>
              {cat.label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <SubmitButton size="sm" pendingText="Aprobando…" aria-label={`Aprobar ${c.full_name}`}>
        Aprobar
      </SubmitButton>
      {/* Below the two, so the button stays level with its field. */}
      {suggestion && (
        <p id={`cat-hint-${c.id}`} className="basis-full text-xs text-muted-foreground">
          {suggestion}
        </p>
      )}
    </RowForm>
  );
}
