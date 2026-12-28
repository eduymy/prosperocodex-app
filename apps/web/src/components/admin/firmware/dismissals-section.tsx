import { restoreDetected, restoreFirmwareSignal } from "@/app/admin/actions/firmware";
import type { Entry } from "@/components/admin/firmware/types";
import { Card, CardContent } from "@/components/ui/card";
import { SubmitButton } from "@/components/ui/submit-button";
import {
  detectedDismissalItems,
  signalDismissalItems,
  type DetectedDismissalRow,
  type DismissalItem,
  type DismissedDoc,
  type SignalDismissalRow,
} from "@/lib/admin/dismissals";
import { formatDate, formatDateTime } from "@/lib/admin/format";
import { getAdminSupabase } from "@/lib/admin/supabase";

// Only these columns of `documents` are granted to authenticated.
const DOC_COLUMNS = "external_id, source_url, title, published_at, firmware_min, firmware_max";

function DismissalList({
  id,
  title,
  empty,
  items,
  action,
}: {
  id: string;
  title: string;
  empty: string;
  items: DismissalItem[];
  action: (form: FormData) => Promise<void>;
}) {
  return (
    <div className="flex flex-col gap-2">
      <h3 id={id} className="font-medium">{title} ({items.length})</h3>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <Card>
          <CardContent>
            <ul aria-labelledby={id} className="flex flex-col">
              {items.map((item) => (
                <li key={item.key} className="flex flex-col items-start gap-2 border-t py-3 first:border-t-0 sm:flex-row sm:justify-between sm:gap-4">
                  <div className="flex min-w-0 flex-col gap-1 text-sm wrap-anywhere">
                    <p className="font-medium">{item.name}</p>
                    <p>
                      {item.what} ·{" "}
                      <a href={item.source.href} rel="noopener noreferrer" className="underline underline-offset-2">
                        {item.source.label}<span className="sr-only"> de {item.name}</span>
                      </a>
                      {item.source.publishedAt && (
                        <span className="text-muted-foreground">
                          {" "}· {item.source.label === "README" ? "fechado" : "publicada"} {formatDate(item.source.publishedAt)}
                        </span>
                      )}
                    </p>
                    <p>Motivo: {item.reason}</p>
                    <p className="text-muted-foreground">Descartado {formatDateTime(item.dismissedAt)}</p>
                  </div>
                  <form action={action}>
                    {Object.entries(item.fields).map(([name, value]) => (
                      <input key={name} type="hidden" name={name} value={value} />
                    ))}
                    <SubmitButton size="sm" variant="outline" pendingText="Restaurando…">
                      Restaurar<span className="sr-only"> {item.restoreLabel}</span>
                    </SubmitButton>
                  </form>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

/** SPEC020 / RF6 — Everything dismissed from the radar (signals and detected), with "Restaurar". */
export async function DismissalsSection({ entries }: { entries: Entry[] }) {
  const supabase = await getAdminSupabase();
  const [signalsRes, detectedRes] = await Promise.all([
    supabase
      .from("firmware_signal_dismissals")
      .select("entry_id, source_url, reason, dismissed_at")
      .order("dismissed_at", { ascending: false }),
    supabase
      .from("firmware_detected_dismissals")
      .select(`id, repo_full_name, document_id, reason, dismissed_at, documents(${DOC_COLUMNS})`)
      .order("dismissed_at", { ascending: false }),
  ]);
  const signals = (signalsRes.data ?? []) as SignalDismissalRow[];
  // The signal dismissals only keep the URL: the title and date of the release come from its document.
  const docsRes = signals.length
    ? await supabase.from("documents").select(DOC_COLUMNS).eq("source_kind", "github").in("source_url", signals.map((s) => s.source_url))
    : null;

  const heading = <h2 id="descartes" className="text-lg font-semibold">Descartes</h2>;
  if (signalsRes.error || detectedRes.error || docsRes?.error) {
    return (
      <section aria-labelledby="descartes" className="flex flex-col gap-3">
        {heading}
        <p role="alert">No se han podido cargar los descartes.</p>
      </section>
    );
  }
  const names = new Map(entries.map((e) => [e.id, e.name]));

  return (
    <section aria-labelledby="descartes" className="flex flex-col gap-3">
      {heading}
      <p className="text-sm text-muted-foreground">
        Lo que se descartó no aparece en el panel ni en la web. Restaurar lo devuelve, si sigue cumpliendo las condiciones para proponerse.
      </p>
      <DismissalList
        id="descartes-senales"
        title="Señales descartadas"
        empty="No hay señales descartadas."
        items={signalDismissalItems(signals, names, (docsRes?.data ?? []) as DismissedDoc[])}
        action={restoreFirmwareSignal}
      />
      <DismissalList
        id="descartes-detectado"
        title="Detectados descartados"
        empty="No hay nada detectado descartado."
        items={detectedDismissalItems((detectedRes.data ?? []) as unknown as DetectedDismissalRow[])}
        action={restoreDetected}
      />
    </section>
  );
}
