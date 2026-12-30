import { approveCandidate } from "@/app/admin/actions/repos";
import type { Candidate } from "@/components/admin/repos/candidate-data";
import type { RowContext } from "@/components/admin/repos/candidate-list";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { SubmitButton } from "@/components/ui/submit-button";
import { preselectedSlug, suggestionText } from "@/lib/category-suggestion";

/** SPEC006 / RF13 — Approve a candidate with a category (ignored and held sensitive). */
export function ApproveForm({ c, here, match, categoryOptions }: { c: Candidate } & RowContext) {
  const suggestion = suggestionText(match);
  const offered = categoryOptions.map((o) => o.slug);
  return (
    <form action={approveCandidate} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="id" value={c.id} />
      <input type="hidden" name="return_to" value={here} />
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
        {suggestion && (
          <p id={`cat-hint-${c.id}`} className="text-xs text-muted-foreground">
            {suggestion}
          </p>
        )}
      </div>
      <SubmitButton size="sm" pendingText="Aprobando…" aria-label={`Aprobar ${c.full_name}`}>
        Aprobar
      </SubmitButton>
    </form>
  );
}
