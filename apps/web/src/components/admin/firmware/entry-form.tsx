import Link from "next/link";
import { saveFirmwareEntry } from "@/app/admin/actions/firmware";
import { EntryFields } from "@/components/admin/firmware/entry-fields";
import type { Entry } from "@/components/admin/firmware/types";
import { Button } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/submit-button";
import { FIRMWARE_KINDS, FIRMWARE_STATES } from "@/lib/admin/validation";
import { backToQueue, editFingerprint, isMoreFieldsError } from "@/lib/admin/firmware-queue";
import { isQueueSlug } from "@/lib/admin/review";
import { format, parse } from "@/lib/firmware";

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Version from a query parameter, normalized to "13.60"; anything else is ignored. */
function versionParam(v: string | undefined): string | undefined {
  if (v === undefined) return undefined;
  try {
    return format(parse(v));
  } catch {
    return undefined;
  }
}

function httpsParam(v: string | undefined): string | undefined {
  try {
    return v && new URL(v).protocol === "https:" ? v : undefined;
  } catch {
    return undefined;
  }
}

const REPO = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/;

type Props = {
  params: Record<string, string | string[] | undefined>;
  entries: Entry[];
  /** Full names of the tracked repos. */
  repos: string[];
  today: string;
};

/** SPEC011 / RF5 and SPEC017 / RF4 — New entry or edit, optionally prefilled from the URL. */
export function EntryForm({ params, entries, repos, today }: Props) {
  // Entry form: empty (new) or the entry being edited, overlaid with a signal ("Aplicar", RF5).
  const editId = first(params.editar);
  // "Editar antes" of a review queue: saving goes back to it.
  const cola = first(params.cola) ?? "";
  const queue = isQueueSlug(cola) ? cola : null;
  const returnTo = first(params.volver)?.slice(0, 1500) ?? "";
  const editing = editId ? entries.find((e) => e.id === editId) : undefined;
  const applied = editing && (params.min !== undefined || params.max !== undefined || params.fuente !== undefined);
  const minParam = versionParam(first(params.min));
  const maxRaw = first(params.max);
  const maxParam = maxRaw === undefined ? undefined : maxRaw === "" ? "" : versionParam(maxRaw);
  const sourceParam = httpsParam(first(params.fuente));
  // SPEC017 / RF4: "Confirmar" / "Añadir a la matriz" open this form prefilled, and a failed save reopens it with
  // what was typed (`newEntryHref`), valid or not: saveFirmwareEntry validates everything again.
  const newId = first(params.nuevo);
  const prefill = editing ? undefined : newId?.slice(0, 100);
  const isPrefill = prefill !== undefined;
  const typed = (key: string, max = 100) => (isPrefill ? first(params[key])?.slice(0, max) : undefined);
  const prefillKind = first(params.tipo);
  const prefillRepo = first(params.repo);
  const defaults = {
    id: editing?.id ?? prefill ?? "",
    name: editing?.name ?? typed("nombre") ?? "",
    kind: editing?.kind ?? (FIRMWARE_KINDS.find((k) => isPrefill && k === prefillKind) ?? "exploit"),
    repo: editing?.repo_full_name ?? (isPrefill && prefillRepo && REPO.test(prefillRepo) ? prefillRepo : ""),
    min: applied && minParam ? minParam : editing ? format(editing.firmware_min) : (typed("min", 10) ?? ""),
    max: applied && maxParam !== undefined ? maxParam : editing?.firmware_max != null ? format(editing.firmware_max) : (typed("max", 10) ?? ""),
    state: editing?.state ?? FIRMWARE_STATES.find((s) => s === typed("estado")) ?? "works",
    source: applied && sourceParam ? sourceParam : (editing?.source_url ?? typed("fuente", 1000) ?? ""),
    verified: applied || (queue === "desfasadas" && editing) ? today : (editing?.verified_at ?? (typed("verificado", 10) || today)),
    notes: editing?.notes ?? typed("notas", 1000) ?? "",
  };

  return (
    <section aria-labelledby="editar-titulo" id="editar" className="scroll-mt-4 flex flex-col gap-3">
      <h2 id="editar-titulo" className="text-lg font-semibold">{editing ? `Editar ${editing.name}` : "Nueva entrada"}</h2>
      {editId && !editing && <p role="alert">No existe la entrada «{editId}».</p>}
      {isPrefill && !params.error && (
        <p role="status" className="text-sm text-muted-foreground">
          Formulario rellenado desde lo detectado, con la fecha de hoy y el estado «Funciona».{" "}
          {defaults.min ? "Revisa la fuente y el rango" : "Completa el firmware mínimo (y el máximo si lo hay)"} y pulsa Crear entrada; no se ha guardado
          nada todavía.
        </p>
      )}
      {queue === "desfasadas" && editing && !applied && !params.error && (
        <p role="status" className="text-sm text-muted-foreground">
          La fecha de verificación es la de hoy (en «Más campos»). Comprueba la fuente antes de guardar.
        </p>
      )}
      {applied && (
        <p role="status" className="text-sm text-muted-foreground">
          Formulario rellenado con los datos de la señal y la fecha de hoy. Revisa la fuente y pulsa Guardar para confirmar; no se ha guardado nada todavía.
        </p>
      )}
      {/* The key remounts the form when a link prefills it (Confirmar / Aplicar): uncontrolled selects ignore a new defaultValue. */}
      <form
        key={JSON.stringify([editing?.id, defaults])}
        action={saveFirmwareEntry}
        className="grid gap-3 sm:grid-cols-2"
      >
        {editing && <input type="hidden" name="original_id" value={editing.id} />}
        {queue && (
          <>
            <input type="hidden" name="queue" value={queue} />
            {editing && <input type="hidden" name="fingerprint" value={editFingerprint(editing)} />}
            <input type="hidden" name="return_to" value={returnTo} />
          </>
        )}
        <EntryFields
          defaults={{ ...defaults, repo_full_name: defaults.repo, firmware_min: defaults.min, firmware_max: defaults.max, source_url: defaults.source, verified_at: defaults.verified }}
          repos={repos}
          readOnlyId={!!editing}
          openMore={isMoreFieldsError(first(params.error)) || (!!editId && !editing)}
        />
        <div className="flex gap-2 sm:col-span-2">
          <SubmitButton pendingText={editing ? "Guardando…" : "Creando…"}>{editing ? "Guardar cambios" : "Crear entrada"}</SubmitButton>
          {(editing || queue) && (
            <Button asChild variant="outline">
              <Link href={queue ? backToQueue(queue, returnTo) : "/admin/firmware"}>Cancelar</Link>
            </Button>
          )}
        </div>
      </form>
    </section>
  );
}
