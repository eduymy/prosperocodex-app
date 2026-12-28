import type { ReactNode } from "react";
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
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { SubmitButton } from "@/components/ui/submit-button";
import { Textarea } from "@/components/ui/textarea";
import { formatDateTime } from "@/lib/admin/format";
import { getAdminSupabase } from "@/lib/admin/supabase";
import { selectorOptions } from "@/lib/categories";
import { getCategories } from "@/lib/get-categories";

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

// A <label> that wraps its control: no ids needed, so it works in repeated rows.
const FIELD = "flex-col items-start gap-1.5 leading-snug";
const CHECK = "min-h-6 gap-2 font-normal leading-snug";
const checkbox = "size-5 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2";

function CatalogForm({ catalog, children }: { catalog?: Catalog; children?: ReactNode }) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <form action={saveCatalog} className="flex flex-col gap-4">
          {catalog && <input type="hidden" name="original_id" value={catalog.id} />}
          <div className="flex flex-wrap items-end gap-3">
            <Label className={FIELD}>
              Identificador
              <Input name="id" defaultValue={catalog?.id} readOnly={!!catalog} required />
            </Label>
            <Label className={FIELD}>
              Tipo
              <NativeSelect name="kind" defaultValue={catalog?.kind ?? "prosperostore"}>
                <NativeSelectOption value="prosperostore">ProsperoStore (una ficha JSON por app)</NativeSelectOption>
                <NativeSelectOption value="payload_manager">Payload Manager (repository.json)</NativeSelectOption>
              </NativeSelect>
            </Label>
            <Label className={FIELD}>
              Nombre
              <Input name="name" defaultValue={catalog?.name} required />
            </Label>
            <Label className={FIELD}>
              Repo de GitHub (propietario/nombre)
              <Input name="repo" defaultValue={catalog?.repo} required />
            </Label>
            <Label className={FIELD}>
              Ruta en el repo
              <Input name="path" defaultValue={catalog?.path} required />
            </Label>
            <Label className={CHECK}>
              <input type="checkbox" name="enabled" defaultChecked={catalog?.enabled ?? true} className={checkbox} /> Activo{catalog && <span className="sr-only"> {catalog.id}</span>}
            </Label>
          </div>
          <Label className={FIELD}>
            Motivo de admisión (criterio legal)
            <Textarea name="review_note" rows={2} defaultValue={catalog?.review_note} required />
          </Label>
          {catalog && <p className="text-xs text-muted-foreground">Cambiar el tipo, el repo o la ruta borra sus apps y vuelve a leerlo desde cero.</p>}
          <div>
            <SubmitButton variant={catalog ? "outline" : "default"} pendingText={catalog ? "Guardando…" : "Añadiendo…"}>
              {catalog ? `Guardar catálogo ${catalog.id}` : "Añadir catálogo"}
            </SubmitButton>
          </div>
        </form>
        {children}
      </CardContent>
    </Card>
  );
}

async function Alerts() {
  const supabase = await getAdminSupabase();
  const cats = await getCategories();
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
  if ([settings, types, channels, requests, catalogs, alerts].some((r) => r.error) || !settings.data || !cats.ok) {
    return <p role="alert">No se ha podido cargar la configuración de alertas.</p>;
  }
  const s = settings.data as Settings;
  // Active categories, plus the disabled ones that are already checked (D6).
  const alertCategories = [
    ...selectorOptions(cats.categories),
    ...s.release_alert_categories.flatMap((slug) => selectorOptions(cats.categories, slug).filter((o) => o.disabled)),
  ];

  return (
    <>
      <section aria-labelledby="ajustes" className="flex flex-col gap-3">
        <h2 id="ajustes" className="text-lg font-semibold">Ajustes</h2>
        <Card>
          <CardContent>
            <form action={saveAlertSettings} className="flex flex-col gap-4">
              <div className="flex flex-wrap gap-3">
                <Label className={FIELD}>
                  Días que dura una alerta
                  <Input type="number" name="alert_ttl_days" min={1} max={365} defaultValue={s.alert_ttl_days} required />
                </Label>
                <Label className={FIELD}>
                  Vida media del orden (horas)
                  <Input type="number" step="0.01" name="half_life_hours" min={0.01} defaultValue={s.half_life_hours} required />
                </Label>
                <Label className={FIELD}>
                  Antigüedad máxima de vídeos (días)
                  <Input type="number" name="first_run_days" min={1} max={365} defaultValue={s.first_run_days} required />
                </Label>
                <Label className={FIELD}>
                  Vídeos leídos por canal
                  <Input type="number" name="youtube_max_results" min={1} max={50} defaultValue={s.youtube_max_results} required />
                </Label>
              </div>
              <fieldset className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
                <legend className="mb-1 font-medium">Categorías cuyas releases generan alerta</legend>
                {alertCategories.map((c) => (
                  <Label key={c.slug} className={CHECK}>
                    <input type="checkbox" name="release_alert_categories" value={c.slug} defaultChecked={s.release_alert_categories.includes(c.slug)} className={checkbox} />
                    {c.label}
                  </Label>
                ))}
              </fieldset>
              <div className="grid gap-3 md:grid-cols-2">
                <Label className={FIELD}>
                  Términos de PS5 (uno por línea)
                  <Textarea name="ps5_terms" rows={4} defaultValue={s.ps5_terms.join("\n")} required />
                </Label>
                <Label className={FIELD}>
                  Otras plataformas, fuera de alcance (uno por línea)
                  <Textarea name="other_platform_terms" rows={4} defaultValue={s.other_platform_terms.join("\n")} />
                </Label>
              </div>
              <div>
                <SubmitButton pendingText="Guardando…">Guardar ajustes</SubmitButton>
              </div>
            </form>
          </CardContent>
        </Card>
      </section>

      <section aria-labelledby="tipos" className="flex flex-col gap-3">
        <h2 id="tipos" className="text-lg font-semibold">Tipos de alerta</h2>
        <p className="text-sm text-muted-foreground">Si un texto coincide con varios tipos, gana el de mayor peso. {"{fw}"} equivale a una versión de firmware.</p>
        {(types.data as AlertType[]).map((t) => (
          <Card key={t.type}>
            <CardContent>
              <form action={saveAlertType} role="group" aria-label={`Tipo ${t.type}`} className="flex flex-col gap-4">
                <input type="hidden" name="type" value={t.type} />
                <p className="font-mono text-sm">{t.type}</p>
                <div className="flex flex-wrap items-end gap-3">
                  <Label className={FIELD}>
                    Etiqueta
                    <Input name="label" defaultValue={t.label} required maxLength={60} />
                  </Label>
                  <Label className={FIELD}>
                    Peso
                    <Input type="number" step="0.01" min={0.01} name="weight" defaultValue={t.weight} required />
                  </Label>
                  <Label className={CHECK}>
                    <input type="checkbox" name="enabled" defaultChecked={t.enabled} className={checkbox} /> Activo<span className="sr-only"> {t.type}</span>
                  </Label>
                </div>
                <Label className={FIELD}>
                  Palabras clave (una por línea)
                  <Textarea name="keywords" rows={3} defaultValue={t.keywords.join("\n")} />
                </Label>
                <div>
                  <SubmitButton variant="outline" pendingText="Guardando…">
                    Guardar tipo {t.type}
                  </SubmitButton>
                </div>
              </form>
            </CardContent>
          </Card>
        ))}
      </section>

      <section aria-labelledby="canales" className="flex flex-col gap-3">
        <h2 id="canales" className="text-lg font-semibold">Canales de YouTube</h2>
        <ul className="flex flex-col">
          {(channels.data as Channel[]).map((c) => (
            <li key={c.channel_id} className="flex flex-col gap-2 border-b py-3">
              <p className="flex flex-wrap items-center gap-2">
                <a href={`https://www.youtube.com/${c.handle}`} rel="noopener noreferrer" className="font-medium underline-offset-4 hover:underline">
                  {c.name}
                </a>
                <Badge variant={c.enabled ? "secondary" : "outline"}>{c.enabled ? "Activo" : "Desactivado"}</Badge>
                <span className="text-xs text-muted-foreground">
                  {c.handle} · último vídeo {formatDateTime(c.last_video_at)}
                </span>
              </p>
              <p className="text-xs">{c.review_note}</p>
              {c.last_error && <p className="text-xs text-destructive">Error: {c.last_error}</p>}
              <div className="flex flex-wrap items-center gap-3">
                <form action={toggleChannel}>
                  <input type="hidden" name="channel_id" value={c.channel_id} />
                  <input type="hidden" name="enabled" value={String(!c.enabled)} />
                  <SubmitButton size="sm" variant="outline" pendingText={c.enabled ? "Desactivando…" : "Activando…"}>
                    {c.enabled ? "Desactivar" : "Activar"}
                    <span className="sr-only"> {c.name}</span>
                  </SubmitButton>
                </form>
                <form action={removeChannel}>
                  <input type="hidden" name="channel_id" value={c.channel_id} />
                  <ConfirmDialog
                    size="sm"
                    verb="Quitar"
                    itemLabel={`el canal ${c.name} (${c.handle}) y, con él, sus vídeos y alertas`}
                    confirmText="Quitar canal"
                    pendingText="Quitando…"
                  >
                    Quitar
                    <span className="sr-only"> {c.name}</span>
                  </ConfirmDialog>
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
                    {r.last_error && <span className="text-destructive"> · {r.last_error}</span>}
                  </span>
                  <form action={cancelChannelRequest}>
                    <input type="hidden" name="handle" value={r.handle} />
                    <SubmitButton size="sm" variant="outline" pendingText="Cancelando…">
                      Cancelar<span className="sr-only"> {r.handle}</span>
                    </SubmitButton>
                  </form>
                </li>
              ))}
            </ul>
          </>
        )}
        <Card>
          <CardContent>
            <form action={requestChannel} className="flex flex-col gap-4">
              <p className="font-medium">Añadir canal</p>
              <div className="flex flex-wrap gap-3">
                <Label className={FIELD}>
                  Handle
                  <Input name="handle" placeholder="@canal" required />
                </Label>
                <Label className={FIELD}>
                  Nombre
                  <Input name="name" required />
                </Label>
              </div>
              <Label className={FIELD}>
                Motivo de admisión (criterio legal: noticias, homebrew o documentación; nada de piratería)
                <Textarea name="review_note" rows={2} required />
              </Label>
              <p className="text-xs text-muted-foreground">youtube-sync lo resuelve en su próxima ejecución (como mucho, 1 h).</p>
              <div>
                <SubmitButton pendingText="Añadiendo…">Añadir canal</SubmitButton>
              </div>
            </form>
          </CardContent>
        </Card>
      </section>

      <section aria-labelledby="catalogos" className="flex flex-col gap-3">
        <h2 id="catalogos" className="text-lg font-semibold">Catálogos homebrew</h2>
        <p className="text-sm text-muted-foreground">Solo informativos: nunca se guardan ni se muestran enlaces de descarga.</p>
        {(catalogs.data as Catalog[]).map((c) => (
          <div key={c.id} className="flex flex-col gap-2">
            {c.last_error && <p className="text-xs text-destructive">Error de {c.id}: {c.last_error}</p>}
            <CatalogForm catalog={c}>
              <form action={removeCatalog} className="border-t pt-4">
                <input type="hidden" name="id" value={c.id} />
                <ConfirmDialog
                  size="sm"
                  verb="Quitar"
                  itemLabel={`el catálogo ${c.name} (${c.id}) y, con él, sus apps y alertas`}
                  confirmText="Quitar catálogo"
                  pendingText="Quitando…"
                >
                  Quitar catálogo {c.id}
                </ConfirmDialog>
              </form>
            </CatalogForm>
          </div>
        ))}
        <h3 className="font-medium">Nuevo catálogo</h3>
        <CatalogForm />
      </section>

      <section aria-labelledby="activas" className="flex flex-col gap-3">
        <h2 id="activas" className="text-lg font-semibold">Alertas activas</h2>
        <ul className="flex flex-col">
          {(alerts.data as AlertRow[]).map((a) => (
            <li key={a.dedupe_key} className="flex flex-wrap items-center justify-between gap-2 border-b py-2">
              <span className="text-sm">
                <span className="font-mono text-xs">{a.type}</span>{" "}
                <a href={a.source_url} rel="noopener noreferrer" className="underline-offset-4 hover:underline">
                  {a.title}
                </a>{" "}
                <span className="text-xs text-muted-foreground">
                  · {a.source_name} · {formatDateTime(a.published_at)}
                </span>
                {a.hidden && <Badge variant="outline" className="ml-1">Oculta</Badge>}
              </span>
              <form action={setAlertHidden}>
                <input type="hidden" name="dedupe_key" value={a.dedupe_key} />
                <input type="hidden" name="hidden" value={String(!a.hidden)} />
                <SubmitButton size="sm" variant="outline" pendingText={a.hidden ? "Mostrando…" : "Ocultando…"}>
                  {a.hidden ? "Mostrar" : "Ocultar"}
                  <span className="sr-only"> alerta {a.title}</span>
                </SubmitButton>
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
      <nav aria-label="Secciones de la página">
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {[["ajustes", "Ajustes"], ["tipos", "Tipos"], ["canales", "Canales"], ["catalogos", "Catálogos"], ["activas", "Alertas activas"]].map(([id, text]) => (
            <li key={id}>
              <a href={`#${id}`} className="underline underline-offset-4">{text}</a>
            </li>
          ))}
        </ul>
      </nav>
      <Suspense fallback={null}>
        <Flash searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Cargando…</p>}>
        <AdminGate>{() => <Alerts />}</AdminGate>
      </Suspense>
    </>
  );
}
