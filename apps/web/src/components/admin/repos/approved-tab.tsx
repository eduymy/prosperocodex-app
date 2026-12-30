import { unapproveCandidate } from "@/app/admin/actions/repos";
import type { ListParams } from "@/components/admin/repos/candidate-data";
import { CandidateList } from "@/components/admin/repos/candidate-list";
import { RowForm } from "@/components/admin/row-actions";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SubmitButton } from "@/components/ui/submit-button";

/** SPEC019 — Approved candidates: one approved by mistake is ignored and its repo stops being tracked. */
export function ApprovedTab({ params }: { params: ListParams }) {
  return (
    <CandidateList
      state="approved"
      params={params}
      renderActions={(c, { here }) => (
        <>
          <RowForm action={unapproveCandidate} name="unapproveCandidate" row={c.id} label={c.full_name} className="flex items-end gap-2">
            <input type="hidden" name="id" value={c.id} />
            <input type="hidden" name="return_to" value={here} />
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <Label htmlFor={`reason-${c.id}`} className="text-xs">
                Motivo para ignorar
              </Label>
              <Input
                id={`reason-${c.id}`}
                aria-label={`Motivo para ignorar ${c.full_name}`}
                aria-describedby={`unapprove-hint-${c.id}`}
                name="reason"
                maxLength={300}
                required
                className="h-7 text-sm"
              />
            </div>
            <SubmitButton size="sm" variant="outline" pendingText="Ignorando…" aria-label={`Ignorar ${c.full_name} y retirar su repo`}>
              Ignorar
            </SubmitButton>
          </RowForm>
          <p id={`unapprove-hint-${c.id}`} className="mt-1.5 text-xs text-muted-foreground">
            Aprobado por error: deja de seguirlo. Se puede volver a aprobar desde Ignorados.
          </p>
        </>
      )}
    />
  );
}
