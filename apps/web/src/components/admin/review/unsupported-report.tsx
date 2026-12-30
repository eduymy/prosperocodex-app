import { cookies } from "next/headers";
import { cache } from "react";
import { undoKeepFirmware } from "@/app/admin/actions/firmware-review";
import { FocusOnMount } from "@/components/admin/repos/focus-on-mount";
import { SubmitButton } from "@/components/ui/submit-button";
import { decodeReport } from "@/lib/admin/batch-report";
import { keepFailureText, keepSummary, type KeepReport } from "@/lib/admin/firmware-review";

/** The report of the last batch, only while the URL carries its nonce (`?lote=`). */
export const readKeepReport = cache(async (nonce: string | string[] | undefined) =>
  nonce ? decodeReport<KeepReport>((await cookies()).get("admin_firmware_batch")?.value, nonce) : null,
);

/** SPEC029 / RF2 — How many were marked, which were not and why, and "Deshacer". */
export function UnsupportedReport({ report }: { report: KeepReport }) {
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
          {bad ? "✗" : "✓"} {keepSummary(report)}
        </p>
        {report.failed.length > 0 && (
          <ul className="flex list-disc flex-col gap-1 pl-5">
            {report.failed.map((f, i) => (
              <li key={`${f.name}-${i}`}>
                <span className="font-medium wrap-anywhere">{f.name}</span>: {keepFailureText(report.action, f.code)}.
              </li>
            ))}
          </ul>
        )}
      </div>
      {report.batchId && (
        <form action={undoKeepFirmware}>
          <input type="hidden" name="batch" value={report.batchId} />
          <SubmitButton size="sm" variant="outline" pendingText="Deshaciendo…">
            Deshacer<span className="sr-only"> el último «Sigue sin soporte»</span>
          </SubmitButton>
        </form>
      )}
    </div>
  );
}
