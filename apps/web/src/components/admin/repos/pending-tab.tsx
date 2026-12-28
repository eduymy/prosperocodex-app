import Link from "next/link";
import { ignoreCandidates } from "@/app/admin/actions/repos";
import { ApproveForm } from "@/components/admin/repos/approve-form";
import { CandidateList, type ListParams } from "@/components/admin/repos/candidate-list";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SubmitButton } from "@/components/ui/submit-button";
import { reviewHref } from "@/lib/admin/review";

/** SPEC006 / RF13 — Pending candidates: approve with a category, or ignore with a reason (one or in bulk). */
export function PendingTab({ params }: { params: ListParams }) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-muted p-3">
        <Button asChild>
          <Link href="/admin/revisar/candidatos">Revisar de uno en uno</Link>
        </Button>
        <p className="min-w-0 flex-1 basis-56 text-sm">
          La forma rápida de decidir: un candidato cada vez, con la categoría sugerida y motivos ya escritos. Aquí abajo puedes buscar e ignorar varios a la vez.
        </p>
      </div>
      <CandidateList
        state="pending"
        params={params}
        renderActions={(c, ctx) => (
          <>
            {/* SPEC021 / D3: on phones a candidate is decided in its queue; the forms are `display: none` there. */}
            <Button asChild size="sm" variant="outline" className="md:hidden">
              <Link href={reviewHref("candidatos", { pos: 0, item: c.id })} prefetch={false}>
                Revisar<span className="sr-only"> {c.full_name}</span>
              </Link>
            </Button>
            <div className="flex flex-col gap-3 max-md:hidden">
              <ApproveForm c={c} {...ctx} />
              <form action={ignoreCandidates} className="flex items-end gap-2">
                <input type="hidden" name="id" value={c.id} />
                <input type="hidden" name="return_to" value={ctx.here} />
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <Label htmlFor={`reason-${c.id}`} className="text-xs">
                    Motivo para ignorar
                  </Label>
                  <Input id={`reason-${c.id}`} aria-label={`Motivo para ignorar ${c.full_name}`} name="reason" maxLength={300} required className="h-7 text-sm" />
                </div>
                <SubmitButton size="sm" variant="outline" pendingText="Ignorando…" aria-label={`Ignorar ${c.full_name}`}>
                  Ignorar
                </SubmitButton>
              </form>
            </div>
          </>
        )}
      />
    </>
  );
}
