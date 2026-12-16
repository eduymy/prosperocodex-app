import Link from "next/link";
import { Suspense } from "react";
import {
  deleteFirmwareEntry,
  dismissFirmwareSignal,
  restoreFirmwareSignal,
  reverifyFirmwareEntry,
  saveFirmwareEntry,
  saveFirmwareInfo,
} from "../../actions";
import { Flash } from "@/components/admin/flash";
import { AdminGate } from "@/components/admin/gate";
import { button, card, danger, input, label, muted, secondary } from "@/components/admin/ui";
import { applyHref, formatRange, isStale, todayMadrid } from "@/lib/admin/firmware";
import { formatDateTime } from "@/lib/admin/format";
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

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const date = (d: string) => d.split("-").reverse().join("-");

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

async function Firmware({ searchParams }: { searchParams: PageProps<"/admin/firmware">["searchParams"] }) {
  const params = await searchParams;
  const supabase = await getAdminSupabase();
  const [infoRes, entriesRes, signalsRes, dismissalsRes, reposRes] = await Promise.all([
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
  ]);
  if (infoRes.error || entriesRes.error || signalsRes.error || dismissalsRes.error || reposRes.error) {
    return <p role="alert">No se han podido cargar los datos de firmware.</p>;
  }
  const info = infoRes.data as Info | null;
  const entries = (entriesRes.data ?? []) as Entry[];
  const signals = (signalsRes.data ?? []) as Signal[];
  const dismissals = (dismissalsRes.data ?? []) as Dismissal[];
  const repos = ((reposRes.data ?? []) as { full_name: string }[]).map((r) => r.full_name);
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
  const defaults = {
    id: editing?.id ?? "",
    name: editing?.name ?? "",
    kind: editing?.kind ?? "exploit",
    repo: editing?.repo_full_name ?? "",
    min: applied && minParam ? minParam : editing ? format(editing.firmware_min) : "",
    max: applied && maxParam !== undefined ? maxParam : editing?.firmware_max != null ? format(editing.firmware_max) : "",
    state: editing?.state ?? "works",
    source: applied && sourceParam ? sourceParam : (editing?.source_url ?? ""),
    verified: applied ? today : (editing?.verified_at ?? today),
    notes: editing?.notes ?? "",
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
            <p className={muted}>
              Ahora: <strong>{format(info.latest_firmware)}</strong>, verificado el {date(info.latest_verified_at)} ·{" "}
              <a href={info.latest_source_url} rel="noopener noreferrer" className="underline underline-offset-2">fuente</a>
            </p>
            <form action={saveFirmwareInfo} className="flex flex-wrap items-end gap-3">
              <label className={label}>
                Versión
                <input className={input} name="latest_firmware" defaultValue={format(info.latest_firmware)} required inputMode="decimal" />
              </label>
              <label className={label}>
                Fuente (https)
                <input className={`${input} w-80`} type="url" name="latest_source_url" defaultValue={info.latest_source_url} required />
              </label>
              <label className={label}>
                Verificado el
                <input className={input} type="date" name="latest_verified_at" defaultValue={info.latest_verified_at} max={today} required />
              </label>
              <label className={label}>
                Días hasta considerar desfasada una verificación
                <input className={`${input} w-24`} type="number" min={1} name="stale_after_days" defaultValue={info.stale_after_days} required />
              </label>
              <button className={button}>Guardar último firmware</button>
            </form>
          </>
        ) : (
          <p role="alert">No hay fila de último firmware en la base de datos.</p>
        )}
      </section>

      <section aria-labelledby="senales" className="flex flex-col gap-3">
        <h2 id="senales" className="text-lg font-semibold">Señales pendientes ({signals.length})</h2>
        <p className={muted}>
          Releases posteriores a la verificación que declaran otro rango de firmware. Son pistas sin verificar: lee la fuente antes de aplicar.
          Aplicar solo rellena el formulario; no se guarda nada hasta que lo confirmes.
        </p>
        {groups.size === 0 && <p className={muted}>No hay señales pendientes.</p>}
        {[...groups.entries()].map(([entryId, list]) => {
          const entry = entryById.get(entryId);
          return (
            <div key={entryId} className={card}>
              <h3 className="font-medium">
                {entry?.name ?? entryId}{" "}
                {entry && <span className="text-sm font-normal text-neutral-600 dark:text-neutral-300">(matriz: {formatRange(entry.firmware_min, entry.firmware_max)})</span>}
              </h3>
              <ul className="flex flex-col">
                {list.map((s) => (
                  <li key={s.source_url} className="flex flex-col gap-2 border-t border-neutral-200 py-3 dark:border-neutral-800">
                    <p className="text-sm">
                      <a href={s.source_url} rel="noopener noreferrer" className="font-medium underline underline-offset-2">{s.title ?? s.source_url}</a>
                      <span className="text-neutral-600 dark:text-neutral-300"> · publicada {formatDateTime(s.published_at)}</span>
                    </p>
                    <p className="text-sm">
                      Declara: <strong>{formatRange(s.firmware_min, s.firmware_max)}</strong>
                      {entry && <> · la matriz dice: {formatRange(entry.firmware_min, entry.firmware_max)}</>}
                    </p>
                    <div className="flex flex-wrap items-end gap-3">
                      <Link href={applyHref(s)} className={`${button} inline-block`}>Aplicar</Link>
                      <form action={dismissFirmwareSignal} className="flex flex-wrap items-end gap-2">
                        <input type="hidden" name="entry_id" value={s.entry_id} />
                        <input type="hidden" name="source_url" value={s.source_url} />
                        <label className="flex flex-col gap-1 text-xs font-medium">
                          Motivo del descarte
                          <input className={`${input} w-72`} name="reason" maxLength={300} required placeholder="Falso positivo: corrige un cuelgue…" />
                        </label>
                        <button className={secondary}>Descartar</button>
                      </form>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
        {dismissals.length > 0 && (
          <details>
            <summary className="cursor-pointer text-sm font-medium">Señales descartadas ({dismissals.length})</summary>
            <ul className="mt-2 flex flex-col">
              {dismissals.map((d) => (
                <li key={`${d.entry_id} ${d.source_url}`} className="flex flex-wrap items-center gap-3 border-b border-neutral-200 py-2 text-sm dark:border-neutral-800">
                  <span>
                    <strong>{entryById.get(d.entry_id)?.name ?? d.entry_id}</strong> ·{" "}
                    <a href={d.source_url} rel="noopener noreferrer" className="underline underline-offset-2">release</a> · {formatDateTime(d.dismissed_at)} · Motivo: {d.reason}
                  </span>
                  <form action={restoreFirmwareSignal}>
                    <input type="hidden" name="entry_id" value={d.entry_id} />
                    <input type="hidden" name="source_url" value={d.source_url} />
                    <button className={secondary}>Restaurar</button>
                  </form>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <section aria-labelledby="matriz" className="flex flex-col gap-3">
        <h2 id="matriz" className="text-lg font-semibold">Matriz de compatibilidad ({entries.length})</h2>
        <p className={muted}>Una verificación se considera desfasada pasados {staleDays} días.</p>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-neutral-800">
                <th className="py-2 pr-4">Nombre</th>
                <th className="py-2 pr-4">Tipo</th>
                <th className="py-2 pr-4">Firmware</th>
                <th className="py-2 pr-4">Estado</th>
                <th className="py-2 pr-4">Fuente</th>
                <th className="py-2 pr-4">Verificada</th>
                <th className="py-2">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.id} className="border-b border-neutral-100 align-top dark:border-neutral-900">
                  <td className="py-2 pr-4 font-medium">{e.name}<br /><span className="font-mono text-xs font-normal text-neutral-600 dark:text-neutral-400">{e.id}</span></td>
                  <td className="py-2 pr-4">{KIND_LABELS[e.kind]}</td>
                  <td className="py-2 pr-4">{formatRange(e.firmware_min, e.firmware_max)}</td>
                  <td className="py-2 pr-4">{STATE_LABELS[e.state]}</td>
                  <td className="py-2 pr-4">
                    <a href={e.source_url} rel="noopener noreferrer" className="underline underline-offset-2">fuente</a>
                  </td>
                  <td className="py-2 pr-4">
                    {date(e.verified_at)}
                    {isStale(e.verified_at, today, staleDays) && (
                      <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">⚠ desfasada</span>
                    )}
                  </td>
                  <td className="py-2">
                    <div className="flex flex-col gap-2">
                      <div className="flex flex-wrap gap-2">
                        <Link href={`/admin/firmware?editar=${encodeURIComponent(e.id)}#editar`} className={`${secondary} inline-block`}>Editar</Link>
                        <form action={reverifyFirmwareEntry}>
                          <input type="hidden" name="id" value={e.id} />
                          <button className={secondary}>Reverificar hoy</button>
                        </form>
                      </div>
                      <form action={deleteFirmwareEntry} className="flex flex-wrap items-center gap-2">
                        <input type="hidden" name="id" value={e.id} />
                        <label className="flex items-center gap-1 text-xs">
                          <input type="checkbox" name="confirm" /> Confirmo borrar {e.name}
                        </label>
                        <button className={danger}>Borrar</button>
                      </form>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="editar-titulo" id="editar" className="flex flex-col gap-3">
        <h2 id="editar-titulo" className="text-lg font-semibold">{editing ? `Editar ${editing.name}` : "Nueva entrada"}</h2>
        {editId && !editing && <p role="alert">No existe la entrada «{editId}».</p>}
        {applied && (
          <p role="status" className={muted}>
            Formulario rellenado con los datos de la señal y la fecha de hoy. Revisa la fuente y pulsa Guardar para confirmar; no se ha guardado nada todavía.
          </p>
        )}
        <form action={saveFirmwareEntry} className="grid gap-3 sm:grid-cols-2">
          {editing && <input type="hidden" name="original_id" value={editing.id} />}
          <label className={label}>
            Identificador (kebab-case)
            <input className={input} name="id" defaultValue={defaults.id} required readOnly={!!editing} />
          </label>
          <label className={label}>
            Nombre
            <input className={input} name="name" defaultValue={defaults.name} required maxLength={100} />
          </label>
          <label className={label}>
            Tipo
            <select className={input} name="kind" defaultValue={defaults.kind}>
              {FIRMWARE_KINDS.map((k) => <option key={k} value={k}>{KIND_LABELS[k]}</option>)}
            </select>
          </label>
          <label className={label}>
            Repositorio seguido
            <select className={input} name="repo_full_name" defaultValue={defaults.repo}>
              <option value="">Ninguno</option>
              {repoOptions.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </label>
          <label className={label}>
            Firmware mínimo
            <input className={input} name="firmware_min" defaultValue={defaults.min} required inputMode="decimal" placeholder="7.00" />
          </label>
          <label className={label}>
            Firmware máximo (vacío = en adelante)
            <input className={input} name="firmware_max" defaultValue={defaults.max} inputMode="decimal" placeholder="13.60" />
          </label>
          <label className={label}>
            Estado
            <select className={input} name="state" defaultValue={defaults.state}>
              {FIRMWARE_STATES.map((s) => <option key={s} value={s}>{STATE_LABELS[s]}</option>)}
            </select>
          </label>
          <label className={label}>
            Verificado el
            <input className={input} type="date" name="verified_at" defaultValue={defaults.verified} max={today} required />
          </label>
          <label className={`${label} sm:col-span-2`}>
            Fuente (https; nunca enlaces de descarga de juegos, PKGs o firmwares)
            <input className={input} type="url" name="source_url" defaultValue={defaults.source} required />
          </label>
          <label className={`${label} sm:col-span-2`}>
            Notas
            <textarea className={input} name="notes" defaultValue={defaults.notes} rows={3} maxLength={1000} />
          </label>
          <div className="flex gap-2 sm:col-span-2">
            <button className={button}>{editing ? "Guardar cambios" : "Crear entrada"}</button>
            {editing && <Link href="/admin/firmware" className={`${secondary} inline-block`}>Cancelar</Link>}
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
      <Suspense fallback={<p className="text-sm text-neutral-500">Cargando…</p>}>
        <AdminGate>{() => <Firmware searchParams={searchParams} />}</AdminGate>
      </Suspense>
    </>
  );
}
