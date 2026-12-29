import { TriangleAlert } from "lucide-react";
import { dismissDetected, saveFirmwareEntry, undoDetectedDismissal, undoDetectedEntry } from "@/app/admin/actions/firmware";
import { EntryFields } from "@/components/admin/firmware/entry-fields";
import { FieldError, invalidProps } from "@/components/admin/review/field-error";
import { DECISION, defineQueue, type ReviewContext } from "@/components/admin/review/queue";
import { DismissForm } from "@/components/admin/review/queues/dismiss-form";
import { LatestRelease } from "@/components/admin/review/queues/latest-release";
import { TONE_CLASSES } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { SubmitButton } from "@/components/ui/submit-button";
import { DETECTED_COLUMNS, dismissalNote, todayMadrid, type Detected } from "@/lib/admin/firmware";
import { detectedEntryFields, isMoreFieldsError, type EntryFieldValues } from "@/lib/admin/firmware-queue";
import { fetchAll, sortDetected } from "@/lib/admin/review";
import { getAdminSupabase } from "@/lib/admin/supabase";
import { getCategories } from "@/lib/get-categories";

const NOT_FIRMWARE_DEPENDENT = "No depende del firmware";

type Unranged = Detected & { takenIds: string[] };

/** Range, state and source of a repo without range, with what was typed if the server rejected it. */
async function RangeForm({ d, ctx }: { d: Unranged; ctx: ReviewContext }) {
  const supabase = await getAdminSupabase();
  const repos = await supabase.from("github_repos").select("full_name").eq("tracked", true).order("full_name");
  const cats = await getCategories();
  // A rejected dismissal ("reason") belongs to the other form.
  const draft = ctx.draft?.field === "reason" ? null : ctx.draft;
  const base = detectedEntryFields(d, d.takenIds, todayMadrid());
  const typed = draft?.values;
  const defaults = Object.fromEntries(
    Object.entries(base).map(([name, value]) => [name, typed ? (typed[name]?.[0] ?? "") : value]),
  ) as EntryFieldValues;
  return (
    <form key={JSON.stringify(defaults)} action={saveFirmwareEntry} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="queue" value={ctx.queue} />
      <input type="hidden" name="return_to" value={ctx.returnTo} />
      <input type="hidden" name="inline" value="1" />
      <input type="hidden" name="item" value={d.repo_full_name} />
      <EntryFields
        defaults={defaults}
        repos={((repos.data ?? []) as { full_name: string }[]).map((r) => r.full_name)}
        categories={cats.ok ? cats.categories : []}
        openMore={isMoreFieldsError(draft?.error)}
        invalid={draft?.field ? { field: draft.field, control: invalidProps(ctx, draft.field), message: <FieldError ctx={ctx} name={draft.field} /> } : undefined}
      />
      <div className="sm:col-span-2">
        <SubmitButton size="lg" className={DECISION} pendingText="Guardando…">
          Guardar en la matriz<span className="sr-only"> {d.repo_full_name}</span>
        </SubmitButton>
      </div>
    </form>
  );
}

/** SPEC017 — Tracked radar repos without a clear firmware range. */
export const unrangedQueue = defineQueue<Unranged>({
  slug: "sin-rango",
  title: "Repos sin rango",
  undo: { "detected-entry": undoDetectedEntry, "detected-dismissal": undoDetectedDismissal },
  items: async (supabase) => {
    const [rows, entries] = await Promise.all([
      fetchAll<Detected>((from, to) =>
        supabase
          .from("radar_detected")
          .select(DETECTED_COLUMNS)
          .eq("origin", "none")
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
  Item: ({ item: d, ctx }) => (
    <div className="flex flex-col gap-3 text-sm break-words">
      <p>
        <Badge className={`${TONE_CLASSES.warning} mr-2`}>
          <TriangleAlert aria-hidden />
          Firmware sin confirmar
        </Badge>
        {d.kind_label}
      </p>
      <p>No hay un rango de firmware claro en sus releases estables ni en el README: no sabemos en qué versiones funciona.</p>
      <p>
        <a href={`https://github.com/${d.repo_full_name}`} rel="noopener noreferrer" className="rounded-sm py-1.5 underline underline-offset-4">
          Ver el repo<span className="sr-only"> {d.repo_full_name}</span>
        </a>
      </p>
      <LatestRelease d={d} />
      {/* One click for the most common reason: these repos do not depend on the firmware. Ruled off
          from the range form below, so it is not read as one of its actions. */}
      <form action={dismissDetected} className="border-b pb-3">
        <input type="hidden" name="queue" value={ctx.queue} />
        <input type="hidden" name="return_to" value={ctx.returnTo} />
        <input type="hidden" name="repo_full_name" value={d.repo_full_name} />
        <input type="hidden" name="document_id" value="" />
        <input type="hidden" name="reason" value={NOT_FIRMWARE_DEPENDENT} />
        <SubmitButton variant="outline" pendingText="Descartando…" className="h-auto min-h-9 whitespace-normal">
          Descartar: {NOT_FIRMWARE_DEPENDENT.toLowerCase()}
          <span className="sr-only"> ({d.repo_full_name})</span>
        </SubmitButton>
      </form>
      <p className="font-medium">Si conoces su rango, guárdalo en la matriz</p>
      <RangeForm d={d} ctx={ctx} />
      <DismissForm
        action={dismissDetected}
        ctx={ctx}
        fields={{ repo_full_name: d.repo_full_name, document_id: "" }}
        itemLabel={`el aviso de ${d.repo_full_name}`}
        placeholder="Otro motivo: no es para PS5…"
        note={dismissalNote(false)}
      />
    </div>
  ),
});
