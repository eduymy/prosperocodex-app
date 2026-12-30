import { confirmDetected, dismissDetected, undoDetectedDismissal, undoDetectedEntry } from "@/app/admin/actions/firmware";
import { EntryEdit } from "@/components/admin/firmware/entry-edit";
import { DECISION, defineQueue } from "@/components/admin/review/queue";
import { DismissForm } from "@/components/admin/review/queues/dismiss-form";
import { LatestRelease } from "@/components/admin/review/queues/latest-release";
import { TONE_CLASSES } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/submit-button";
import { confirmHref, DETECTED_COLUMNS, dismissalNote, formatRange, todayMadrid, type Detected } from "@/lib/admin/firmware";
import { detectedEntryFields, detectedFingerprint, fromQueue } from "@/lib/admin/firmware-queue";
import { formatDate } from "@/lib/admin/format";
import { fetchAll, sortDetected } from "@/lib/admin/review";
import { cn } from "@/lib/utils";

/** A detected repo and the matrix identifiers already taken, which decide the one it would get. */
type PendingDetected = Detected & { takenIds: string[] };

/** SPEC017 — Detected repos with a range, pending confirmation. */
export const detectedQueue = defineQueue<PendingDetected>({
  slug: "detectado",
  title: "Firmware detectado",
  undo: { "detected-entry": undoDetectedEntry, "detected-dismissal": undoDetectedDismissal },
  items: async (supabase) => {
    const [rows, entries] = await Promise.all([
      fetchAll<Detected>((from, to) =>
        supabase
          .from("radar_detected")
          .select(DETECTED_COLUMNS)
          .neq("origin", "none")
          .order("repo_full_name")
          .range(from, to),
      ),
      fetchAll<{ id: string }>((from, to) => supabase.from("firmware_compat").select("id").order("id").range(from, to)),
    ]);
    const takenIds = entries.map((e) => e.id);
    return sortDetected(rows).map((d) => ({ ...d, takenIds }));
  },
  keyOf: (d) => d.repo_full_name,
  titleOf: (d) => d.repo_full_name,
  Item: ({ item: d, ctx }) => {
    const fields = detectedEntryFields(d, d.takenIds, todayMadrid());
    const range = formatRange(d.firmware_min, d.firmware_max);
    return (
      <div className="flex flex-col gap-3 text-sm break-words">
        <p>
          <Badge className={`${TONE_CLASSES.warning} mr-2`}>Sin verificar</Badge>
          {d.kind_label} ·{" "}
          <a href={`https://github.com/${d.repo_full_name}`} rel="noopener noreferrer" className="rounded-sm py-1.5 underline underline-offset-4">
            Ver el repo<span className="sr-only"> {d.repo_full_name}</span>
          </a>
        </p>
        <p>
          Declara: <strong>{range}</strong>
        </p>
        <p className="text-muted-foreground">
          {d.origin === "readme"
            ? "Según el README (puede mezclar versiones)"
            : d.from_latest_release === false && d.latest_release_tag
              ? "Según una release anterior, no la última"
              : "Según la release"}
          {d.firmware_source === "llm" && " · estimado por IA"}
          {d.source_url && (
            <>
              {" "}
              ·{" "}
              <a href={d.source_url} rel="noopener noreferrer" className="rounded-sm py-1.5 underline underline-offset-4">
                Fuente<span className="sr-only"> de {d.repo_full_name}</span>
              </a>
            </>
          )}
          {d.published_at && ` · ${d.origin === "readme" ? "fechado" : "publicada"} ${formatDate(d.published_at)}`}
        </p>
        <LatestRelease d={d} />
        <div className="rounded-lg border p-3">
          <p className="font-medium">Se guardará en la matriz</p>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
            <dt className="text-muted-foreground">Identificador</dt>
            <dd className="font-mono">{fields.id}</dd>
            <dt className="text-muted-foreground">Nombre</dt>
            <dd>{fields.name}</dd>
            <dt className="text-muted-foreground">Tipo y repo</dt>
            <dd>
              {d.kind_label} · {fields.repo_full_name}
            </dd>
            <dt className="text-muted-foreground">Rango y estado</dt>
            <dd>{range} · Funciona</dd>
            <dt className="text-muted-foreground">Fuente</dt>
            <dd className="wrap-anywhere">{fields.source_url}</dd>
            <dt className="text-muted-foreground">Verificada</dt>
            <dd>hoy, {formatDate(fields.verified_at)} · sin notas</dd>
          </dl>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <form action={confirmDetected} className="w-full sm:w-auto">
            <input type="hidden" name="queue" value={ctx.queue} />
            <input type="hidden" name="return_to" value={ctx.returnTo} />
            <input type="hidden" name="item" value={d.repo_full_name} />
            <input type="hidden" name="fingerprint" value={detectedFingerprint(d, fields.id)} />
            <SubmitButton size="lg" className={DECISION} pendingText="Confirmando…">
              Confirmar<span className="sr-only"> {d.repo_full_name}</span>
            </SubmitButton>
          </form>
          <EntryEdit
            id={d.repo_full_name}
            name={d.repo_full_name}
            creates
            href={fromQueue(confirmHref(d, d.takenIds), ctx.queue, ctx.returnTo)}
            className={cn(buttonVariants({ size: "lg", variant: "outline" }), DECISION)}
          >
            Editar antes<span className="sr-only"> de confirmar {d.repo_full_name}</span>
          </EntryEdit>
        </div>
        <DismissForm
          action={dismissDetected}
          ctx={ctx}
          fields={{ repo_full_name: d.repo_full_name, document_id: d.document_id ?? "" }}
          itemLabel={`la propuesta de ${d.repo_full_name}`}
          placeholder="No depende del firmware…"
          note={dismissalNote(true)}
        />
      </div>
    );
  },
});
