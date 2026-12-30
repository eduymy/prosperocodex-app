import Link from "next/link";
import { saveFirmwareEntry } from "@/app/admin/actions/firmware";
import { EntryDialogCancel, EntryDialogError, EntryDialogForm, EntryDialogSubmit, type SaveEntry } from "@/components/admin/firmware/entry-dialog-form";
import { EntryFields } from "@/components/admin/firmware/entry-fields";
import type { Entry } from "@/components/admin/firmware/types";
import { Button } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/submit-button";
import { formatRange, rejectedEditValues } from "@/lib/admin/firmware";
import { formatDate } from "@/lib/admin/format";
import { FIRMWARE_STATES } from "@/lib/admin/validation";
import { categoryLabel, categoryMap, type RepoCategory } from "@/lib/categories";
import { backToQueue, editFingerprint, editSignalsWarning, isMoreFieldsError, type SignalRef } from "@/lib/admin/firmware-queue";
import { isReturnSlug, queueErrorField, reviewHref, signalKey, UNSUPPORTED_SLUG } from "@/lib/admin/review";
import { format, parse } from "@/lib/firmware";
import { STATE_LABELS } from "@/lib/radar";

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
  /** Pending signals of the whole matrix, newest first. */
  signals: SignalRef[];
  /** Full names of the tracked repos. */
  repos: string[];
  categories: RepoCategory[];
  today: string;
  /** SPEC029 / D6 — Inside the dialog of an existing entry: no heading, and saved without leaving the page. */
  dialog?: { save: SaveEntry };
};

/** SPEC011 / RF5 and SPEC017 / RF4 — New entry or edit, optionally prefilled from the URL. */
export function EntryForm({ params, entries, signals, repos, categories, today, dialog }: Props) {
  // Entry form: empty (new) or the entry being edited, overlaid with a signal ("Aplicar", RF5).
  const editId = first(params.editar);
  // "Editar antes" of a review queue: saving goes back to it.
  const cola = first(params.cola) ?? "";
  const queue = isReturnSlug(cola) ? cola : null;
  // Both queues bring the admin to check an old verification: the date of today comes filled in.
  const checking = queue === "desfasadas" || queue === UNSUPPORTED_SLUG;
  const returnTo = first(params.volver)?.slice(0, 1500) ?? "";
  const editing = editId ? entries.find((e) => e.id === editId) : undefined;
  // SPEC021 / RF5: a rejected edit comes back with what was typed, not with what the database holds.
  const rejected = editing ? rejectedEditValues(params) : null;
  const applied = editing && !rejected && (params.min !== undefined || params.max !== undefined || params.fuente !== undefined);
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
  const knownKind = (slug: string | undefined) => categories.find((c) => c.slug === slug)?.slug;
  const stored = {
    id: editing?.id ?? prefill ?? "",
    name: editing?.name ?? typed("nombre") ?? "",
    kind: editing?.kind ?? (isPrefill ? knownKind(prefillKind) : undefined) ?? knownKind("exploit") ?? categories[0]?.slug ?? "",
    repo: editing?.repo_full_name ?? (isPrefill && prefillRepo && REPO.test(prefillRepo) ? prefillRepo : ""),
    min: applied && minParam ? minParam : editing ? (editing.firmware_min === null ? "" : format(editing.firmware_min)) : (typed("min", 10) ?? ""),
    max: applied && maxParam !== undefined ? maxParam : editing?.firmware_max != null ? format(editing.firmware_max) : (typed("max", 10) ?? ""),
    state: editing?.state ?? FIRMWARE_STATES.find((s) => s === typed("estado")) ?? "works",
    source: applied && sourceParam ? sourceParam : (editing?.source_url ?? typed("fuente", 1000) ?? ""),
    verified: applied || (checking && editing) ? today : (editing?.verified_at ?? (typed("verificado", 10) || today)),
    notes: editing?.notes ?? typed("notas", 1000) ?? "",
  };
  const defaults = rejected
    ? {
        id: stored.id,
        name: rejected.name,
        kind: knownKind(rejected.kind) ?? stored.kind,
        repo: rejected.repo_full_name,
        min: rejected.firmware_min,
        max: rejected.firmware_max,
        state: FIRMWARE_STATES.find((s) => s === rejected.state) ?? stored.state,
        source: rejected.source_url,
        verified: rejected.verified_at,
        notes: rejected.notes,
      }
    : stored;
  // The signal that saving would apply: the one of the link, or the one still typed as source after a rejection.
  const appliedUrl = applied ? first(params.fuente) : rejected && defaults.source !== editing?.source_url ? defaults.source : undefined;

  // SPEC021 / D2: what saving this edit would hide.
  const entrySignals = editing ? signals.filter((s) => s.entry_id === editing.id) : [];
  const warning = editSignalsWarning(entrySignals, defaults.verified, appliedUrl);
  // SPEC021 / RF5: folded unless something brought the admin to the form. A rejected save always carries `editar` or `nuevo`.
  const open = editId !== undefined || isPrefill || queue !== null;

  // A rejected save: the focus goes to the field the message names, which says it too (WCAG 3.3.1).
  const error = first(params.error);
  const badField = error && open ? (queueErrorField(error) ?? (error.startsWith("Ya existe") ? "id" : undefined)) : undefined;
  const errorId = dialog ? "dialog-editar-error" : "editar-error";
  const invalid = badField
    ? {
        field: badField,
        control: { autoFocus: true, "aria-invalid": true, "aria-describedby": errorId },
        message: <p id={errorId} className="text-sm text-destructive">{error}</p>,
      }
    : undefined;

  const heading = (
    <h2 id="editar-titulo" className="inline text-lg font-semibold wrap-anywhere">{editing ? `Editar ${editing.name}` : "Nueva entrada"}</h2>
  );
  // From the dialog, a link must not take what was typed with it.
  const linkTarget = dialog ? "_blank" : undefined;
  const newTab = dialog && <span className="sr-only"> (se abre en otra pestaña)</span>;
  const fields = (
    <>
        {editing && <input type="hidden" name="original_id" value={editing.id} />}
        {entrySignals.map((s) => (
          <input key={s.source_url} type="hidden" name="shown_signal" value={s.source_url} />
        ))}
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
          categories={categories}
          readOnlyId={!!editing}
          openMore={isMoreFieldsError(error) || (!!editId && !editing)}
          invalid={invalid}
        />
        {editing && warning && (
          <p className="rounded-lg border border-warning-foreground p-3 text-sm wrap-anywhere sm:col-span-2">
            {warning.text}{" "}
            <Link href={reviewHref("senales", { pos: 0, item: signalKey(editing.id, warning.newest.source_url) })} target={linkTarget} className="underline underline-offset-4">
              {warning.link}<span className="sr-only"> de {editing.name}</span>
              {newTab}
            </Link>
            .
          </p>
        )}
        {/* In the dialog the buttons stay at hand while the fields scroll. */}
        <div className={dialog ? "sticky bottom-0 -mx-4 flex flex-wrap gap-2 border-t bg-popover px-4 py-3 sm:col-span-2 [&>*]:h-auto [&>*]:min-h-8 [&>*]:max-w-full [&>*]:whitespace-normal" : "flex gap-2 sm:col-span-2"}>
          {dialog ? (
            <EntryDialogSubmit>Guardar cambios</EntryDialogSubmit>
          ) : (
            <SubmitButton pendingText={editing ? "Guardando…" : "Creando…"}>{editing ? "Guardar cambios" : "Crear entrada"}</SubmitButton>
          )}
          {dialog ? (
            <EntryDialogCancel />
          ) : (editing || queue) && (
            <Button asChild variant="outline">
              <Link href={queue ? backToQueue(queue, returnTo) : "/admin/firmware"}>Cancelar</Link>
            </Button>
          )}
        </div>
    </>
  );
  // What is said above the fields.
  const notices = (
    <>
      {editId && !editing && <p role="alert">No existe la entrada «{editId}».</p>}
      {isPrefill && !params.error && (
        <p role="status" className="text-sm text-muted-foreground">
          Formulario rellenado desde lo detectado, con la fecha de hoy y el estado «Funciona».{" "}
          {defaults.min || defaults.max ? "Revisa la fuente y el rango" : "Completa el rango de firmware (mínimo, máximo o los dos)"} y pulsa Crear entrada; no se ha guardado
          nada todavía.
        </p>
      )}
      {checking && editing && !applied && !params.error && (
        <p role="status" className="text-sm text-muted-foreground">
          La fecha de verificación es la de hoy (en «Más campos»). Comprueba la fuente antes de guardar.
        </p>
      )}
      {applied && (
        <p role="status" className="text-sm text-muted-foreground">
          Formulario rellenado con los datos de la señal y la fecha de hoy. Revisa la fuente y pulsa Guardar para confirmar; no se ha guardado nada todavía.
        </p>
      )}
      {editing && rejected && (
        <p className="text-sm text-muted-foreground wrap-anywhere">
          El formulario conserva lo que escribiste. Ahora en la matriz: {editing.name} · {categoryLabel(categoryMap(categories), editing.kind)} ·{" "}
          {editing.repo_full_name ?? "sin repositorio"} · {formatRange(editing.firmware_min, editing.firmware_max)} ·{" "}
          {STATE_LABELS[editing.state]} · verificada {formatDate(editing.verified_at)} ·{" "}
          <a href={editing.source_url} target={linkTarget} rel="noopener noreferrer" className="underline underline-offset-4">
            fuente<span className="sr-only"> guardada de {editing.name}</span>
            {newTab}
          </a>
          .
          {(editing.notes ?? "") !== rejected.notes && <> Notas guardadas: {editing.notes ? `«${editing.notes}»` : "ninguna"}.</>}
        </p>
      )}
    </>
  );
  const body = (
    <div className="mt-3 flex flex-col gap-3">
      {!dialog && notices}
      {/* In the dialog there is no page notice for an error that is not about one field. */}
      {dialog && error && !badField && <EntryDialogError message={error} />}
      {dialog ? (
        // The notices go inside the form: its fixed buttons only hold on from where the form starts.
        <EntryDialogForm save={dialog.save}>
          <div className="flex flex-col gap-3 empty:hidden sm:col-span-2">{notices}</div>
          {fields}
        </EntryDialogForm>
      ) : (
        // The key remounts the form when a link prefills it (Confirmar / Aplicar): uncontrolled selects ignore a new defaultValue.
        <form key={JSON.stringify([editing?.id, defaults])} action={saveFirmwareEntry} className="grid gap-3 sm:grid-cols-2">
          {fields}
        </form>
      )}
    </div>
  );

  if (dialog) return body;

  return (
    // Focusable so that "Editar" in a row leaves the keyboard here (see `HashAnchor`).
    <section aria-labelledby="editar-titulo" id="editar" tabIndex={-1} className="scroll-mt-4 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">
      {/* Only the idle "Nueva entrada" folds: with a form in use, "Editar" in its row always lands on it open. */}
      {open ? (
        <>
          {heading}
          {body}
        </>
      ) : (
        <details>
          <summary className="cursor-pointer rounded-sm py-1 outline-none focus-visible:ring-2 focus-visible:ring-ring">{heading}</summary>
          {body}
        </details>
      )}
    </section>
  );
}
