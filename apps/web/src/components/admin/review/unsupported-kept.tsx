import { ChevronDown } from "lucide-react";
import { undoKeepFirmware } from "@/app/admin/actions/firmware-review";
import { chevronClass, summaryClass } from "@/components/radar/disclosure";
import { SubmitButton } from "@/components/ui/submit-button";
import { groupKept, type KeptRow } from "@/lib/admin/firmware-review";
import { formatDate } from "@/lib/admin/format";
import { fetchAll } from "@/lib/admin/review";
import { getAdminSupabase } from "@/lib/admin/supabase";
import { format } from "@/lib/firmware";

/**
 * SPEC029 / RF2 — What is marked "Sigue sin soporte" for the latest firmware, with its "Deshacer": the report
 * of a batch is gone as soon as the page is left.
 */
export async function UnsupportedKept({ latest }: { latest: number }) {
  const supabase = await getAdminSupabase();
  let rows: KeptRow[];
  try {
    rows = await fetchAll<KeptRow>((from, to) =>
      supabase
        .from("firmware_reviews")
        .select("batch_id, entry_id, name, reviewed_at, firmware_max, firmware_compat(firmware_max)")
        .eq("latest_firmware", latest)
        .is("undone_at", null)
        .order("reviewed_at", { ascending: false })
        .order("batch_id")
        .order("name")
        .order("entry_id")
        .range(from, to),
    );
  } catch {
    return <p className="text-sm text-muted-foreground">No se ha podido cargar lo que ya has marcado.</p>;
  }
  // One whose maximum has changed since is back in the list: it is not marked any more.
  rows = rows.filter((r) => r.firmware_compat?.firmware_max === r.firmware_max);
  if (rows.length === 0) return null;
  return (
    <details className="group rounded-lg border">
      <summary className={`${summaryClass} flex items-center justify-between gap-2 p-3 text-sm font-medium`}>
        <span>
          Marcadas como «Sigue sin soporte» para {format(latest)} ({rows.length})
        </span>
        <ChevronDown aria-hidden className={chevronClass} />
      </summary>
      <ul className="flex flex-col border-t px-3">
        {groupKept(rows).map((batch) => {
          const names = batch.names.join(", ");
          return (
            <li key={batch.id} className="flex flex-wrap items-center gap-2 border-b py-2 text-sm last:border-b-0">
              <div className="min-w-0 flex-1 basis-56 wrap-anywhere">
                <p className="text-muted-foreground">
                  Marcadas el {formatDate(batch.at)}: {batch.names.length === 1 ? "1 herramienta" : `${batch.names.length} herramientas`}
                </p>
                <p>{names}</p>
              </div>
              <form action={undoKeepFirmware} className="ml-auto">
                <input type="hidden" name="batch" value={batch.id} />
                <SubmitButton size="sm" variant="outline" pendingText="Deshaciendo…">
                  Deshacer<span className="sr-only">: {names}</span>
                </SubmitButton>
              </form>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
