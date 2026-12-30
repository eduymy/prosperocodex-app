import Link from "next/link";
import { BatchList } from "@/components/admin/repos/batch-list";
import type { ListParams } from "@/components/admin/repos/candidate-data";
import { Button } from "@/components/ui/button";

/** SPEC030 / D3 — Pending candidates: in bulk here, or one at a time in their queue. */
export function PendingTab({ params }: { params: ListParams }) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-3 sm:rounded-lg sm:border sm:bg-muted sm:p-3">
        <Button asChild variant="outline">
          <Link href="/admin/revisar/candidatos">Revisar de uno en uno</Link>
        </Button>
        <p className="min-w-0 flex-1 basis-56 text-sm max-sm:sr-only">Para mirar un candidato con más calma, con su categoría sugerida y motivos ya escritos.</p>
      </div>
      <BatchList state="pending" params={params} />
    </>
  );
}
