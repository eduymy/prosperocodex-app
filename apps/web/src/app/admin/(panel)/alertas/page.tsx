import { Suspense } from "react";
import {
  cancelChannelRequest,
  removeCatalog,
  removeChannel,
  requestChannel,
  saveAlertSettings,
  saveAlertType,
  saveCatalog,
  setAlertHidden,
  toggleChannel,
} from "../../actions";
import { Flash } from "@/components/admin/flash";
import { AdminGate } from "@/components/admin/gate";
import { button, card, danger, input, label, muted, secondary } from "@/components/admin/ui";
import { formatDateTime } from "@/lib/admin/format";
import { getAdminSupabase } from "@/lib/admin/supabase";
import { CATEGORIES } from "@/lib/admin/validation";
import { CATEGORY_LABELS } from "@/lib/ranking";

type Settings = {
  alert_ttl_days: number;
  half_life_hours: number;
  first_run_days: number;
  youtube_max_results: number;
  release_alert_categories: string[];
  ps5_terms: string[];
  other_platform_terms: string[];
};
type AlertType = { type: string; label: string; weight: number; keywords: string[]; enabled: boolean };
type Channel = { channel_id: string; handle: string; name: string; enabled: boolean; review_note: string; last_video_at: string | null; last_error: string | null };
type Request = { handle: string; name: string; requested_at: string; last_error: string | null };
type Catalog = { id: string; kind: "prosperostore" | "payload_manager"; name: string; repo: string; path: string; enabled: boolean; review_note: string; last_error: string | null };
type AlertRow = { dedupe_key: string; type: string; title: string; source_name: string; source_url: string; published_at: string; hidden: boolean };

function CatalogForm({ catalog }: { catalog?: Catalog }) {
  return (
    <form action={saveCatalog} className={card}>
      {catalog && <input type="hidden" name="original_id" value={catalog.id} />}
      <div className="flex flex-wrap gap-3">
        <label className={label}>
          Identificador
          <input className={input} name="id" defaultValue={catalog?.id} readOnly={!!catalog} required />
        </label>
        <label className={label}>
          Tipo
          <select className={input} name="kind" defaultValue={catalog?.kind ?? "prosperostore"}>
            <option value="prosperostore">ProsperoStore (una ficha JSON por app)</option>
            <option value="payload_manager">Payload Manager (repository.json)</option>
          </select>
        </label>
        <label className={label}>
          Nombre
          <input className={input} name="name" defaultValue={catalog?.name} required />
        </label>
        <label className={label}>
          Repo de GitHub (propietario/nombre)
          <input className={input} name="repo" defaultValue={catalog?.repo} required />
        </label>
        <label className={label}>
          Ruta en el repo
          <input className={input} name="path" defaultValue={catalog?.path} required />
        </label>
        <label className="flex items-center gap-1 text-sm">
          <input type="checkbox" name="enabled" defaultChecked={catalog?.enabled ?? true} /> Activo
        </label>
      </div>
      <label className={label}>
        Motivo de admisión (criterio legal)
        <textarea className={input} name="review_note" rows={2} defaultValue={catalog?.review_note} required />
      </label>
      {catalog && <p className="text-xs text-neutral-500">Cambiar el tipo, el repo o la ruta borra sus apps y vuelve a leerlo desde cero.</p>}
      <div>
        <button className={catalog ? secondary : button}>{catalog ? "Guardar catálogo" : "Añadir catálogo"}</button>
      </div>
    </form>
  );
}

async function Alerts() {
  const supabase = await getAdminSupabase();
  const [settings, types, channels, requests, catalogs, alerts] = await Promise.all([
    supabase.from("alert_settings").select("alert_ttl_days, half_life_hours, first_run_days, youtube_max_results, release_alert_categories, ps5_terms, other_platform_terms").eq("id", 1).maybeSingle(),
    supabase.from("alert_types").select("type, label, weight, keywords, enabled").order("weight", { ascending: false }),
    supabase.from("youtube_channels").select("channel_id, handle, name, enabled, review_note, last_video_at, last_error").order("handle"),
    supabase.from("youtube_channel_requests").select("handle, name, requested_at, last_error").order("requested_at"),
    supabase.from("catalog_sources").select("id, kind, name, repo, path, enabled, review_note, last_error").order("id"),
    supabase
      .from("alerts")
      .select("dedupe_key, type, title, source_name, source_url, published_at, hidden")
      .eq("active", true)
      .gt("expires_at", new Date().toISOString())
      .order("published_at", { ascending: false })
      .limit(100),
  ]);
  if ([settings, types, channels, requests, catalogs, alerts].some((r) => r.error) || !settings.data) {
    return <p role="alert">No se ha podido cargar la configuración de alertas.</p>;
  }
  const s = settings.data as Settings;

  return (
    <>
      <section aria-labelledby="ajustes" className="flex flex-col gap-3">
        <h2 id="ajustes" className="text-lg font-semibold">Ajustes</h2>
        <form action={saveAlertSettings} className={card}>
          <div className="flex flex-wrap gap-3">
            <label className={label}>
              Días que dura una alerta
              <input className={input} type="number" name="alert_ttl_days" min={1} max={365} defaultValue={s.alert_ttl_days} required />
            </label>
            <label className={label}>
              Vida media del orden (horas)
              <input className={input} type="number" step="0.01" name="half_life_hours" min={0.01} defaultValue={s.half_life_hours} required />
            </label>
            <label className={label}>
              Antigüedad máxima de vídeos (días)
              <input className={input} type="number" name="first_run_days" min={1} max={365} defaultValue={s.first_run_days} required />
            </label>
            <label className={label}>
              Vídeos leídos por canal
              <input className={input} type="number" name="youtube_max_results" min={1} max={50} defaultValue={s.youtube_max_results} required />
            </label>
          </div>
          <fieldset className="flex flex-wrap gap-3 text-sm">
            <legend className="mb-1 font-medium">Categorías cuyas releases generan alerta</legend>
            {CATEGORIES.map((c) => (
              <label key={c} className="flex items-center gap-1">
                <input type="checkbox" name="release_alert_categories" value={c} defaultChecked={s.release_alert_categories.includes(c)} />
                {CATEGORY_LABELS[c]}
              </label>
            ))}
          </fieldset>
          <div className="flex flex-wrap gap-3">
            <label className={label}>
              Términos de PS5 (uno por línea)
              <textarea className={input} name="ps5_terms" rows={4} defaultValue={s.ps5_terms.join("\n")} required />
            </label>
            <label className={label}>
              Otras plataformas, fuera de alcance (uno por línea)
              <textarea className={input} name="other_platform_terms" rows={4} defaultValue={s.other_platform_terms.join("\n")} />
            </label>
          </div>
          <div>
            <button className={button}>Guardar ajustes</button>
          </div>
        </form>
      </section>

      <section aria-labelledby="tipos" className="flex flex-col gap-3">
        <h2 id="tipos" className="text-lg font-semibold">Tipos de alerta</h2>
        <p className={muted}>Si un texto coincide con varios tipos, gana el de mayor peso. {"{fw}"} equivale a una versión de firmware.</p>
        {(types.data as AlertType[]).map((t) => (
          <form key={t.type} action={saveAlertType} className={card}>
            <input type="hidden" name="type" value={t.type} />
            <p className="font-mono text-sm">{t.type}</p>
            <div className="flex flex-wrap gap-3">
              <label className={label}>
                Etiqueta
                <input className={input} name="label" defaultValue={t.label} required maxLength={60} />
              </label>
              <label className={label}>
                Peso
                <input className={input} type="number" step="0.01" min={0.01} name="weight" defaultValue={t.weight} required />
              </label>
              <label className="flex items-center gap-1 text-sm">
                <input type="checkbox" name="enabled" defaultChecked={t.enabled} /> Activo
              </label>
            </div>
            <label className={label}>
              Palabras clave (una por línea)
              <textarea className={input} name="keywords" rows={3} defaultValue={t.keywords.join("\n")} />
            </label>
            <div>
              <button className={secondary}>Guardar tipo</button>
            </div>
          </form>
        ))}
      </section>

      <section aria-labelledby="canales" className="flex flex-col gap-3">
        <h2 id="canales" className="text-lg font-semibold">Canales de YouTube</h2>
        <ul className="flex flex-col">
          {(channels.data as Channel[]).map((c) => (
            <li key={c.channel_id} className="flex flex-col gap-2 border-b border-neutral-200 py-3 dark:border-neutral-800">
              <p>
                <a href={`https://www.youtube.com/${c.handle}`} rel="noopener noreferrer" className="font-medium underline-offset-4 hover:underline">
                  {c.name}
                </a>{" "}
                <span className="text-xs text-neutral-600 dark:text-neutral-400">
                  {c.handle} · {c.enabled ? "activo" : "desactivado"} · último vídeo {formatDateTime(c.last_video_at)}
                </span>
              </p>
              <p className="text-xs">{c.review_note}</p>
              {c.last_error && <p className="text-xs text-red-800 dark:text-red-300">Error: {c.last_error}</p>}
              <div className="flex flex-wrap items-end gap-4">
                <form action={toggleChannel}>
                  <input type="hidden" name="channel_id" value={c.channel_id} />
                  <input type="hidden" name="enabled" value={String(!c.enabled)} />
                  <button className={secondary}>{c.enabled ? "Desactivar" : "Activar"}</button>
                </form>
                <form action={removeChannel} className="flex items-end gap-2">
                  <input type="hidden" name="channel_id" value={c.channel_id} />
                  <label className="flex items-center gap-1 text-xs">
                    <input type="checkbox" name="confirm" /> Confirmo: se borran sus vídeos y alertas
                  </label>
                  <button className={danger}>Quitar</button>
                </form>
              </div>
            </li>
          ))}
        </ul>
        {(requests.data as Request[]).length > 0 && (
          <>
            <h3 className="font-medium">Pendientes de resolver</h3>
            <ul className="flex flex-col gap-2">
              {(requests.data as Request[]).map((r) => (
                <li key={r.handle} className="flex flex-wrap items-center gap-3 text-sm">
                  <span>
                    {r.handle} ({r.name}) · pedido {formatDateTime(r.requested_at)}
                    {r.last_error && <span className="text-red-800 dark:text-red-300"> · {r.last_error}</span>}
                  </span>
                  <form action={cancelChannelRequest}>
                    <input type="hidden" name="handle" value={r.handle} />
                    <button className={secondary}>Cancelar</button>
                  </form>
                </li>
              ))}
            </ul>
          </>
        )}
        <form action={requestChannel} className={card}>
          <p className="font-medium">Añadir canal</p>
          <div className="flex flex-wrap gap-3">
            <label className={label}>
              Handle
              <input className={input} name="handle" placeholder="@canal" required />
            </label>
            <label className={label}>
              Nombre
              <input className={input} name="name" required />
            </label>
          </div>
          <label className={label}>
            Motivo de admisión (criterio legal: noticias, homebrew o documentación; nada de piratería)
            <textarea className={input} name="review_note" rows={2} required />
          </label>
          <p className="text-xs text-neutral-500">youtube-sync lo resuelve en su próxima ejecución (como mucho, 1 h).</p>
          <div>
            <button className={button}>Añadir canal</button>
          </div>
        </form>
      </section>

      <section aria-labelledby="catalogos" className="flex flex-col gap-3">
        <h2 id="catalogos" className="text-lg font-semibold">Catálogos homebrew</h2>
        <p className={muted}>Solo informativos: nunca se guardan ni se muestran enlaces de descarga.</p>
        {(catalogs.data as Catalog[]).map((c) => (
          <div key={c.id} className="flex flex-col gap-2">
            {c.last_error && <p className="text-xs text-red-800 dark:text-red-300">Error de {c.id}: {c.last_error}</p>}
            <CatalogForm catalog={c} />
            <form action={removeCatalog} className="flex items-end gap-2">
              <input type="hidden" name="id" value={c.id} />
              <label className="flex items-center gap-1 text-xs">
                <input type="checkbox" name="confirm" /> Confirmo: se borran sus apps y alertas
              </label>
              <button className={danger}>Quitar catálogo {c.id}</button>
            </form>
          </div>
        ))}
        <h3 className="font-medium">Nuevo catálogo</h3>
        <CatalogForm />
      </section>

      <section aria-labelledby="activas" className="flex flex-col gap-3">
        <h2 id="activas" className="text-lg font-semibold">Alertas activas</h2>
        <ul className="flex flex-col">
          {(alerts.data as AlertRow[]).map((a) => (
            <li key={a.dedupe_key} className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 py-2 dark:border-neutral-800">
              <span className="text-sm">
                <span className="font-mono text-xs">{a.type}</span>{" "}
                <a href={a.source_url} rel="noopener noreferrer" className="underline-offset-4 hover:underline">
                  {a.title}
                </a>{" "}
                <span className="text-xs text-neutral-600 dark:text-neutral-400">
                  · {a.source_name} · {formatDateTime(a.published_at)}
                  {a.hidden && " · oculta"}
                </span>
              </span>
              <form action={setAlertHidden}>
                <input type="hidden" name="dedupe_key" value={a.dedupe_key} />
                <input type="hidden" name="hidden" value={String(!a.hidden)} />
                <button className={a.hidden ? secondary : danger}>{a.hidden ? "Mostrar" : "Ocultar"}</button>
              </form>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

/** SPEC006 / RF16 — Alerts configuration (SPEC005) and hiding alerts. */
export default function AlertsAdminPage({ searchParams }: PageProps<"/admin/alertas">) {
  return (
    <>
      <h1 className="text-2xl font-semibold">Alertas</h1>
      <Suspense fallback={null}>
        <Flash searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<p className="text-sm text-neutral-500">Cargando…</p>}>
        <AdminGate>{() => <Alerts />}</AdminGate>
      </Suspense>
    </>
  );
}
