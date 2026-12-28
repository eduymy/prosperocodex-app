import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import {
  deleteFirmwareEntry,
  dismissDetected,
  dismissFirmwareSignal,
  restoreFirmwareSignal,
  reverifyFirmwareEntry,
  saveFirmwareEntry,
  saveFirmwareInfo,
} from "../../actions";
import { Flash } from "@/components/admin/flash";
import { AdminGate } from "@/components/admin/gate";
import { StatusBadge, TONE_CLASSES } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { SubmitButton } from "@/components/ui/submit-button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { applyHref, confirmHref, dismissalNote, formatRange, isStale, RADAR_KIND_LABEL, todayMadrid, type Detected } from "@/lib/admin/firmware";
import { formatDate, formatDateTime } from "@/lib/admin/format";
import { getAdminSupabase } from "@/lib/admin/supabase";
import { FIRMWARE_KINDS, FIRMWARE_STATES } from "@/lib/admin/validation";
import { format, parse } from "@/lib/firmware";
import { KIND_LABELS, STATE_LABELS, type Signal } from "@/lib/radar";

type Entry = {
  id: string;
  name: string;
  kind: (typeof FIRMWARE_KINDS)[number];
  repo_full_name: string | null;
  firmware_min: number;
  firmware_max: number | null;
  state: (typeof FIRMWARE_STATES)[number];
  source_url: string;
  verified_at: string;
  notes: string | null;
};
type Info = { latest_firmware: number; latest_source_url: string; latest_verified_at: string; stale_after_days: number };
type Dismissal = { entry_id: string; source_url: string; reason: string; dismissed_at: string };

// A <label> that wraps its control: no ids needed.
const FIELD = "flex-col items-start gap-1.5 leading-snug";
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

/** One proposal of the detected radar (SPEC017 / RF4): what was found, its source, and the two actions. */
function DetectedItem({ d, takenIds, warning }: { d: Detected; takenIds: string[]; warning?: boolean }) {
  const hasRange = d.firmware_min !== null;
  return (
    <li className="flex flex-col gap-2 border-t py-3 first:border-t-0">
      <p className="text-sm">
        {warning ? (
          <Badge className={`${TONE_CLASSES.warning} mr-2`}>
            <TriangleAlert aria-hidden />
            Firmware sin confirmar
          </Badge>
        ) : (
          <Badge className={`${TONE_CLASSES.warning} mr-2`}>Sin verificar</Badge>
        )}
        <a href={`https://github.com/${d.repo_full_name}`} rel="noopener noreferrer" className="font-medium underline underline-offset-2">{d.repo_full_name}</a>
        <span className="text-muted-foreground"> · {RADAR_KIND_LABEL[d.kind]}</span>
      </p>
      {hasRange ? (
        <p className="text-sm">
          Declara: <strong>{formatRange(d.firmware_min, d.firmware_max)}</strong>
          {d.origin === "readme" && <span className="text-muted-foreground"> · según el README (puede mezclar versiones)</span>}
          {d.firmware_source === "llm" && <span className="text-muted-foreground"> · estimado por IA</span>}
          {d.source_url && (
            <>
              {" "}·{" "}
              <a href={d.source_url} rel="noopener noreferrer" className="underline underline-offset-2">
                {d.origin === "readme" ? "README" : "release"}<span className="sr-only"> de {d.repo_full_name}</span>
              </a>
              {d.published_at && <span className="text-muted-foreground"> · {d.origin === "readme" ? "fechado" : "publicada"} {formatDate(d.published_at)}</span>}
            </>
          )}
        </p>
      ) : (
        <p className="text-sm">No hay un rango de firmware claro en sus releases estables ni en el README: no sabemos en qué versiones funciona.</p>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <Button asChild variant={warning ? "outline" : "default"}>
          <Link href={confirmHref(d, takenIds)}>
            {warning ? "Añadir a la matriz" : "Confirmar"}<span className="sr-only"> {d.repo_full_name}</span>
          </Link>
        </Button>
        <form action={dismissDetected} className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="repo_full_name" value={d.repo_full_name} />
          <input type="hidden" name="document_id" value={d.document_id ?? ""} />
          <Label className={FIELD}>
            Motivo del descarte<span className="sr-only"> de {d.repo_full_name}</span>
            <Input className="sm:w-72" name="reason" maxLength={300} aria-required="true" placeholder="No es un exploit de PS5…" />
          </Label>
          <ConfirmDialog
            variant="outline"
            verb="Descartar"
            itemLabel={`la propuesta de ${d.repo_full_name}${hasRange ? ` (${formatRange(d.firmware_min, d.firmware_max)})` : " sin rango"}`}
            description={`Se guarda con tu motivo. ${dismissalNote(hasRange)}`}
            confirmText="Descartar"
            pendingText="Descartando…"
          >
            Descartar<span className="sr-only"> {d.repo_full_name}</span>
          </ConfirmDialog>
        </form>
      </div>
    </li>
  );
}

async function Firmware({ searchParams }: { searchParams: PageProps<"/admin/firmware">["searchParams"] }) {
  const params = await searchParams;
  const supabase = await getAdminSupabase();
  const [infoRes, entriesRes, signalsRes, dismissalsRes, reposRes, detectedRes] = await Promise.all([
    supabase.from("firmware_info").select("latest_firmware, latest_source_url, latest_verified_at, stale_after_days").maybeSingle(),
    supabase
      .from("firmware_compat")
      .select("id, name, kind, repo_full_name, firmware_min, firmware_max, state, source_url, verified_at, notes")
      .order("kind")
      .order("name"),
    supabase
      .from("firmware_signals")
      .select("entry_id, repo, title, source_url, published_at, firmware_min, firmware_max")
      .order("published_at", { ascending: false }),
    supabase
      .from("firmware_signal_dismissals")
      .select("entry_id, source_url, reason, dismissed_at")
      .order("dismissed_at", { ascending: false }),
    supabase.from("github_repos").select("full_name").eq("tracked", true).order("full_name"),
    supabase
      .from("firmware_detected")
      .select("repo_full_name, name, kind, firmware_min, firmware_max, source_url, published_at, firmware_source, document_id, origin")
      .order("repo_full_name"),
  ]);
  if (infoRes.error || entriesRes.error || signalsRes.error || dismissalsRes.error || reposRes.error || detectedRes.error) {
    return <p role="alert">No se han podido cargar los datos de firmware.</p>;
  }
  const info = infoRes.data as Info | null;
  const entries = (entriesRes.data ?? []) as Entry[];
  const signals = (signalsRes.data ?? []) as Signal[];
  const dismissals = (dismissalsRes.data ?? []) as Dismissal[];
  const repos = ((reposRes.data ?? []) as { full_name: string }[]).map((r) => r.full_name);
  const detectedAll = (detectedRes.data ?? []) as Detected[];
  const detected = detectedAll.filter((d) => d.origin !== "none");
  const unranged = detectedAll.filter((d) => d.origin === "none");
  const takenIds = entries.map((e) => e.id);
  const today = todayMadrid();
  const staleDays = info?.stale_after_days ?? 30;

  // Entry form: empty (new) or the entry being edited, overlaid with a signal ("Aplicar", RF5).
  const editId = first(params.editar);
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
    verified: applied ? today : (editing?.verified_at ?? (typed("verificado", 10) || today)),
    notes: editing?.notes ?? typed("notas", 1000) ?? "",
  };
  const repoOptions = defaults.repo && !repos.some((r) => r.toLowerCase() === defaults.repo.toLowerCase()) ? [defaults.repo, ...repos] : repos;

  const entryById = new Map(entries.map((e) => [e.id, e]));
  const groups = new Map<string, Signal[]>();
  for (const s of signals) groups.set(s.entry_id, [...(groups.get(s.entry_id) ?? []), s]);

  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="ultimo" className="flex flex-col gap-3">
        <h2 id="ultimo" className="text-lg font-semibold">Último firmware</h2>
        {info ? (
          <>
            <p className="text-sm text-muted-foreground">
              Ahora: <strong className="text-foreground">{format(info.latest_firmware)}</strong>, verificado el {formatDate(info.latest_verified_at)} ·{" "}
              <a href={info.latest_source_url} rel="noopener noreferrer" className="underline underline-offset-2">fuente</a>
            </p>
            <form action={saveFirmwareInfo} className="flex flex-wrap items-end gap-3">
              <Label className={FIELD}>
                Versión
                <Input name="latest_firmware" defaultValue={format(info.latest_firmware)} required inputMode="decimal" />
              </Label>
              <Label className={FIELD}>
                Fuente (https)
                <Input className="sm:w-80" type="url" name="latest_source_url" defaultValue={info.latest_source_url} required />
              </Label>
              <Label className={FIELD}>
                Verificado el
                <Input type="date" name="latest_verified_at" defaultValue={info.latest_verified_at} max={today} required />
              </Label>
              <Label className={FIELD}>
                Días hasta considerar desfasada una verificación
                <Input className="w-24" type="number" min={1} name="stale_after_days" defaultValue={info.stale_after_days} required />
              </Label>
              <div className="basis-full">
                <SubmitButton pendingText="Guardando…">Guardar último firmware</SubmitButton>
              </div>
            </form>
          </>
        ) : (
          <p role="alert">No hay fila de último firmware en la base de datos.</p>
        )}
      </section>

      <section aria-labelledby="senales" className="flex flex-col gap-3">
        <h2 id="senales" className="text-lg font-semibold">Señales pendientes ({signals.length})</h2>
        <p className="text-sm text-muted-foreground">
          Releases posteriores a la verificación que declaran otro rango de firmware. Son pistas sin verificar: lee la fuente antes de aplicar.
          Aplicar solo rellena el formulario; no se guarda nada hasta que lo confirmes.
        </p>
        {groups.size === 0 && <p className="text-sm text-muted-foreground">No hay señales pendientes.</p>}
        {[...groups.entries()].map(([entryId, list]) => {
          const entry = entryById.get(entryId);
          return (
            <Card key={entryId}>
              <CardContent className="flex flex-col gap-2">
                <h3 className="font-medium">
                  {entry?.name ?? entryId}{" "}
                  {entry && <span className="text-sm font-normal text-muted-foreground">(matriz: {formatRange(entry.firmware_min, entry.firmware_max)})</span>}
                </h3>
                <ul className="flex flex-col">
                  {list.map((s) => (
                    <li key={s.source_url} className="flex flex-col gap-2 border-t py-3">
                      <p className="text-sm">
                        <Badge variant="outline" className="mr-2">Sin verificar</Badge>
                        <a href={s.source_url} rel="noopener noreferrer" className="font-medium underline underline-offset-2">{s.title ?? s.source_url}</a>
                        <span className="text-muted-foreground"> · publicada {formatDateTime(s.published_at)}</span>
                      </p>
                      <p className="text-sm">
                        Declara: <strong>{formatRange(s.firmware_min, s.firmware_max)}</strong>
                        {entry && <> · la matriz dice: {formatRange(entry.firmware_min, entry.firmware_max)}</>}
                      </p>
                      <div className="flex flex-wrap items-end gap-3">
                        <Button asChild>
                          <Link href={applyHref(s)}>
                            Aplicar<span className="sr-only"> señal a {entry?.name ?? entryId}</span>
                          </Link>
                        </Button>
                        <form action={dismissFirmwareSignal} className="flex flex-wrap items-end gap-2">
                          <input type="hidden" name="entry_id" value={s.entry_id} />
                          <input type="hidden" name="source_url" value={s.source_url} />
                          <Label className={FIELD}>
                            Motivo del descarte
                            <Input className="sm:w-72" name="reason" maxLength={300} required placeholder="Falso positivo: corrige un cuelgue…" />
                          </Label>
                          <SubmitButton variant="outline" pendingText="Descartando…">Descartar</SubmitButton>
                        </form>
                      </div>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          );
        })}
        {dismissals.length > 0 && (
          <details>
            <summary className="cursor-pointer rounded-sm text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
              Señales descartadas ({dismissals.length})
            </summary>
            <ul className="mt-2 flex flex-col">
              {dismissals.map((d) => (
                <li key={`${d.entry_id} ${d.source_url}`} className="flex flex-wrap items-center gap-3 border-b py-2 text-sm">
                  <span>
                    <strong>{entryById.get(d.entry_id)?.name ?? d.entry_id}</strong> ·{" "}
                    <a href={d.source_url} rel="noopener noreferrer" className="underline underline-offset-2">release<span className="sr-only"> de {entryById.get(d.entry_id)?.name ?? d.entry_id}</span></a> · {formatDateTime(d.dismissed_at)} · Motivo: {d.reason}
                  </span>
                  <form action={restoreFirmwareSignal}>
                    <input type="hidden" name="entry_id" value={d.entry_id} />
                    <input type="hidden" name="source_url" value={d.source_url} />
                    <SubmitButton size="sm" variant="outline" pendingText="Restaurando…">
                      Restaurar<span className="sr-only"> señal de {entryById.get(d.entry_id)?.name ?? d.entry_id}</span>
                    </SubmitButton>
                  </form>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <section aria-labelledby="detectado" className="flex flex-col gap-3">
        <h2 id="detectado" className="text-lg font-semibold">Detectado automáticamente ({detected.length})</h2>
        <p className="text-sm text-muted-foreground">
          Repos seguidos de exploit, HEN o payload cuya release más reciente (o su README, si no hay ninguna) declara un rango de firmware. En
          la web se muestran como «sin verificar». Confirmar solo abre el formulario de la matriz rellenado; no se guarda nada hasta que lo revises.
        </p>
        {detected.length === 0 ? (
          <p className="text-sm text-muted-foreground">No hay nada pendiente de confirmar.</p>
        ) : (
          <Card>
            <CardContent>
              <ul className="flex flex-col">{detected.map((d) => <DetectedItem key={d.repo_full_name} d={d} takenIds={takenIds} />)}</ul>
            </CardContent>
          </Card>
        )}
      </section>

      <section aria-labelledby="sin-rango" className="flex flex-col gap-3">
        <h2 id="sin-rango" className="flex items-center gap-2 text-lg font-semibold">
          <TriangleAlert aria-hidden className="size-5 text-warning-foreground" />
          Sin rango (firmware sin confirmar) ({unranged.length})
        </h2>
        <p className="text-sm text-muted-foreground">
          Repos de radar seguidos sin un rango de firmware claro en sus releases estables ni en el README, y sin entrada en la matriz. En la web salen con el aviso
          «Firmware sin confirmar». Añádelos a la matriz con su rango o descártalos.
        </p>
        {unranged.length === 0 ? (
          <p className="text-sm text-muted-foreground">Ningún repo está sin rango.</p>
        ) : (
          <Card className="ring-warning-foreground">
            <CardContent>
              <ul className="flex flex-col">{unranged.map((d) => <DetectedItem key={d.repo_full_name} d={d} takenIds={takenIds} warning />)}</ul>
            </CardContent>
          </Card>
        )}
      </section>

      <section aria-labelledby="matriz" className="flex flex-col gap-3">
        <h2 id="matriz" className="text-lg font-semibold">Matriz de compatibilidad ({entries.length})</h2>
        <p className="text-sm text-muted-foreground">Una verificación se considera desfasada pasados {staleDays} días.</p>
        <Table regionLabel="Tabla de la matriz de compatibilidad">
          <TableHeader>
            <TableRow>
              <TableHead>Nombre</TableHead>
              <TableHead>Tipo</TableHead>
              <TableHead>Firmware</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead>Fuente</TableHead>
              <TableHead>Verificada</TableHead>
              <TableHead>Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {entries.map((e) => (
              <TableRow key={e.id} className="align-top">
                <TableCell className="font-medium whitespace-normal">
                  {e.name}
                  <br />
                  <span className="font-mono text-xs font-normal text-muted-foreground">{e.id}</span>
                </TableCell>
                <TableCell>{KIND_LABELS[e.kind]}</TableCell>
                <TableCell>{formatRange(e.firmware_min, e.firmware_max)}</TableCell>
                <TableCell><StatusBadge kind="matrix" status={e.state} /></TableCell>
                <TableCell>
                  <a href={e.source_url} rel="noopener noreferrer" className="underline underline-offset-2">fuente<span className="sr-only"> de {e.name}</span></a>
                </TableCell>
                <TableCell>
                  {formatDate(e.verified_at)}
                  {isStale(e.verified_at, today, staleDays) && (
                    <StatusBadge kind="validity" status="warning" label="Desfasada" className="ml-1" />
                  )}
                </TableCell>
                <TableCell>
                  <div className="flex flex-wrap gap-2">
                    <Button asChild size="sm" variant="outline">
                      <Link href={`/admin/firmware?editar=${encodeURIComponent(e.id)}#editar`}>
                        Editar<span className="sr-only"> {e.name}</span>
                      </Link>
                    </Button>
                    <form action={reverifyFirmwareEntry}>
                      <input type="hidden" name="id" value={e.id} />
                      <SubmitButton size="sm" variant="outline" pendingText="Reverificando…">
                        Reverificar hoy<span className="sr-only"> {e.name}</span>
                      </SubmitButton>
                    </form>
                    <form action={deleteFirmwareEntry}>
                      <input type="hidden" name="id" value={e.id} />
                      <ConfirmDialog
                        size="sm"
                        itemLabel={`la entrada ${e.name} (${formatRange(e.firmware_min, e.firmware_max)}) y sus descartes de señales`}
                        confirmText="Borrar entrada"
                      >
                        Borrar<span className="sr-only"> {e.name}</span>
                      </ConfirmDialog>
                    </form>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>

      <section aria-labelledby="editar-titulo" id="editar" className="flex flex-col gap-3">
        <h2 id="editar-titulo" className="text-lg font-semibold">{editing ? `Editar ${editing.name}` : "Nueva entrada"}</h2>
        {editId && !editing && <p role="alert">No existe la entrada «{editId}».</p>}
        {isPrefill && !params.error && (
          <p role="status" className="text-sm text-muted-foreground">
            Formulario rellenado desde lo detectado, con la fecha de hoy y el estado «Funciona».{" "}
            {defaults.min ? "Revisa la fuente y el rango" : "Completa el firmware mínimo (y el máximo si lo hay)"} y pulsa Crear entrada; no se ha guardado
            nada todavía.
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
          <Label className={`${FIELD} [&>*]:w-full`}>
            Identificador (kebab-case)
            <Input name="id" defaultValue={defaults.id} required readOnly={!!editing} />
          </Label>
          <Label className={`${FIELD} [&>*]:w-full`}>
            Nombre
            <Input name="name" defaultValue={defaults.name} required maxLength={100} />
          </Label>
          <Label className={FIELD}>
            Tipo
            <NativeSelect name="kind" defaultValue={defaults.kind} className="w-full">
              {FIRMWARE_KINDS.map((k) => <NativeSelectOption key={k} value={k}>{KIND_LABELS[k]}</NativeSelectOption>)}
            </NativeSelect>
          </Label>
          <Label className={FIELD}>
            Repositorio seguido
            <NativeSelect name="repo_full_name" defaultValue={defaults.repo} className="w-full">
              <NativeSelectOption value="">Ninguno</NativeSelectOption>
              {repoOptions.map((r) => <NativeSelectOption key={r} value={r}>{r}</NativeSelectOption>)}
            </NativeSelect>
          </Label>
          <Label className={`${FIELD} [&>*]:w-full`}>
            Firmware mínimo
            <Input name="firmware_min" defaultValue={defaults.min} required inputMode="decimal" placeholder="7.00" />
          </Label>
          <Label className={`${FIELD} [&>*]:w-full`}>
            Firmware máximo (vacío = en adelante)
            <Input name="firmware_max" defaultValue={defaults.max} inputMode="decimal" placeholder="13.60" />
          </Label>
          <Label className={FIELD}>
            Estado
            <NativeSelect name="state" defaultValue={defaults.state} className="w-full">
              {FIRMWARE_STATES.map((s) => <NativeSelectOption key={s} value={s}>{STATE_LABELS[s]}</NativeSelectOption>)}
            </NativeSelect>
          </Label>
          <Label className={`${FIELD} [&>*]:w-full`}>
            Verificado el
            <Input type="date" name="verified_at" defaultValue={defaults.verified} max={today} required />
          </Label>
          <Label className={`${FIELD} sm:col-span-2 [&>*]:w-full`}>
            Fuente (https; nunca enlaces de descarga de juegos, PKGs o firmwares)
            <Input type="url" name="source_url" defaultValue={defaults.source} required />
          </Label>
          <Label className={`${FIELD} sm:col-span-2 [&>*]:w-full`}>
            Notas
            <Textarea name="notes" defaultValue={defaults.notes} rows={3} maxLength={1000} />
          </Label>
          <div className="flex gap-2 sm:col-span-2">
            <SubmitButton pendingText={editing ? "Guardando…" : "Creando…"}>{editing ? "Guardar cambios" : "Crear entrada"}</SubmitButton>
            {editing && (
              <Button asChild variant="outline">
                <Link href="/admin/firmware">Cancelar</Link>
              </Button>
            )}
          </div>
        </form>
      </section>
    </div>
  );
}

/** SPEC011 / RF7 — Firmware matrix: latest firmware, entries and pending signals. */
export default function FirmwarePage({ searchParams }: PageProps<"/admin/firmware">) {
  return (
    <>
      <h1 className="text-2xl font-semibold">Firmware</h1>
      <Suspense fallback={null}>
        <Flash searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Cargando…</p>}>
        <AdminGate>{() => <Firmware searchParams={searchParams} />}</AdminGate>
      </Suspense>
    </>
  );
}
