import { cookies } from "next/headers";
import { cache } from "react";
import { undoCandidateBatch } from "@/app/admin/actions/repos";
import { FocusOnMount } from "@/components/admin/repos/focus-on-mount";
import { SubmitButton } from "@/components/ui/submit-button";
import { decodeReport, REPORT_COOKIE } from "@/lib/admin/batch-report";
import { batchSummary, failureText } from "@/lib/admin/candidate-batch";

/** The report of the last batch, only while the URL carries its nonce (`?lote=`). */
export const readBatchReport = cache(async (nonce: string | string[] | undefined) =>
  nonce ? decodeReport((await cookies()).get(REPORT_COOKIE)?.value, nonce) : null,
);

/** SPEC030 / RF3 — How many were decided, which were not and why, and "Deshacer". */
export async function BatchReportView({ nonce, returnTo }: { nonce: string | string[] | undefined; returnTo: string }) {
  const report = await readBatchReport(nonce);
  if (!report) return null;
  const bad = !!report.error || (report.done === 0 && report.failed.length > 0);
  return (
    <div
      id="lote"
      tabIndex={-1}
      role="group"
      aria-labelledby="lote-resumen"
      className={`flex flex-col items-start gap-2 rounded-lg border p-3 text-sm break-words ${bad ? "border-destructive/40 bg-destructive/10" : "bg-muted"} outline-none focus-visible:ring-2 focus-visible:ring-ring`}
    >
      <FocusOnMount key={report.nonce} id="lote" />
      <div role={bad ? "alert" : "status"} className="flex min-w-0 flex-col gap-2">
        <p id="lote-resumen" className="font-medium">
          {bad ? "✗" : "✓"} {batchSummary(report)}
        </p>
        {report.failed.length > 0 && (
          <ul className="flex list-disc flex-col gap-1 pl-5">
            {report.failed.map((f, i) => (
              <li key={`${f.name}-${i}`}>
                <span className="font-medium break-all">{f.name}</span>: {failureText(f.code)}.
              </li>
            ))}
          </ul>
        )}
      </div>
      {report.batchId && (
        <form action={undoCandidateBatch}>
          <input type="hidden" name="batch" value={report.batchId} />
          <input type="hidden" name="return_to" value={returnTo} />
          <SubmitButton size="sm" variant="outline" pendingText="Deshaciendo…">
            Deshacer<span className="sr-only"> el último lote</span>
          </SubmitButton>
        </form>
      )}
    </div>
  );
}
