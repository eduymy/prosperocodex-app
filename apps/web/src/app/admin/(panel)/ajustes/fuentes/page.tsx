import { randomUUID } from "node:crypto";
import { Suspense } from "react";
import { cancelChannelRequest, removeCatalog, removeChannel, requestChannel, saveCatalog, toggleChannel } from "@/app/admin/actions/settings";
import { Flash } from "@/components/admin/flash";
import { AdminGate } from "@/components/admin/gate";
import { RowForm, RowList, RowNote } from "@/components/admin/row-actions";
import { SectionLink } from "@/components/admin/section-link";
import { CheckField, FormError, SelectField, SUMMARY, TextareaField, TextField } from "@/components/admin/settings/fields";
import { readDraft } from "@/components/admin/settings/read-draft";
import { SettingsNav } from "@/components/admin/settings/settings-nav";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { NativeSelectOption } from "@/components/ui/native-select";
import { SubmitButton } from "@/components/ui/submit-button";
import { formKey, formState, type FormState } from "@/lib/admin/form-draft";
import { formatDateTime } from "@/lib/admin/format";
import { getAdminSupabase } from "@/lib/admin/supabase";

type Channel = { channel_id: string; handle: string; name: string; enabled: boolean; review_note: string; last_video_at: string | null; last_error: string | null };
type Request = { handle: string; name: string; requested_at: string; last_error: string | null };
type Catalog = { id: string; kind: "prosperostore" | "payload_manager"; name: string; repo: string; path: string; enabled: boolean; review_note: string; last_error: string | null };

function CatalogForm({ state, catalog }: { state: FormState; catalog?: Catalog }) {
  return (
    <form key={`${state.draft?.nonce ?? ""}${JSON.stringify(catalog ?? null)}`} action={saveCatalog} noValidate className="flex flex-col gap-4">
      {catalog && <input type="hidden" name="original_id" value={catalog.id} />}
      <FormError state={state} />
      <div className="flex flex-wrap items-start gap-4">
        <TextField
          state={state}
          name="id"
          label="Identificador"
          saved={catalog?.id}
          readOnly={!!catalog}
          help={catalog ? "No se puede cambiar." : "Nombre interno, en minúsculas y con guiones. No se podrá cambiar."}
        />
        <SelectField state={state} name="kind" label="Tipo" wrapper="sm:w-96" saved={catalog?.kind ?? "prosperostore"} help="El formato en que está escrito el catálogo, para saber cómo leerlo.">
          <NativeSelectOption value="prosperostore">ProsperoStore (una ficha JSON por app)</NativeSelectOption>
          <NativeSelectOption value="payload_manager">Payload Manager (repository.json)</NativeSelectOption>
        </SelectField>
        <TextField state={state} name="name" label="Nombre" saved={catalog?.name} help="Se muestra como fuente de las apps y alertas de este catálogo." />
        <TextField state={state} name="repo" label="Repo de GitHub (propietario/nombre)" saved={catalog?.repo} help="El repositorio del que se lee el catálogo." />
        <TextField state={state} name="path" label="Ruta en el repo" saved={catalog?.path} help="La carpeta de fichas o el fichero del catálogo dentro del repositorio." />
        <CheckField
          state={state}
          name="enabled"
          label={<>Activo{catalog && <span className="sr-only"> {catalog.id}</span>}</>}
          saved={catalog?.enabled ?? true}
          help="Desactivado, deja de leerse."
        />
      </div>
      <TextareaField
        state={state}
        name="review_note"
        label="Motivo de admisión (criterio legal)"
        rows={2}
        saved={catalog?.review_note}
        help="Deja constancia de por qué este catálogo es legal; no se publica en la web."
      />
      {catalog && <p className="text-xs text-muted-foreground">Cambiar el tipo, el repo o la ruta borra sus apps y vuelve a leerlo desde cero.</p>}
      <div>
        <SubmitButton variant={catalog ? "outline" : "default"} pendingText={catalog ? "Guardando…" : "Añadiendo…"}>
          {catalog ? `Guardar catálogo ${catalog.id}` : "Añadir catálogo"}
        </SubmitButton>
      </div>
    </form>
  );
}

async function Sources({ searchParams }: { searchParams: PageProps<"/admin/ajustes/fuentes">["searchParams"] }) {
  const supabase = await getAdminSupabase();
  const draft = await readDraft(searchParams);
  const [channels, requests, catalogs] = await Promise.all([
    supabase.from("youtube_channels").select("channel_id, handle, name, enabled, review_note, last_video_at, last_error").order("handle"),
    supabase.from("youtube_channel_requests").select("handle, name, requested_at, last_error").order("requested_at"),
    supabase.from("catalog_sources").select("id, kind, name, repo, path, enabled, review_note, last_error").order("id"),
  ]);
  if ([channels, requests, catalogs].some((r) => r.error)) {
    return <p role="alert">No se han podido cargar las fuentes.</p>;
  }

  const newChannel = formState(draft, formKey("channel"));
  const newCatalog = formState(draft, formKey("catalog"));

  return (
    <>
      <section aria-labelledby="canales" className="flex flex-col gap-3">
        <h2 id="canales" className="text-lg font-semibold">Canales de YouTube</h2>
        <p className="text-sm text-muted-foreground">De los canales activos se leen los vídeos nuevos. Quitar un canal borra también sus vídeos y alertas.</p>
        <RowList stamp={randomUUID()} headingId="canales">
        <ul className="flex flex-col">
          {(channels.data as Channel[]).map((c) => (
            <li key={c.channel_id} data-row={c.channel_id} className="flex flex-col gap-2 border-b py-3">
              <RowNote row={c.channel_id} at="start" />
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
                <RowForm action={toggleChannel} name="toggleChannel" row={c.channel_id} label={c.name}>
                  <input type="hidden" name="channel_id" value={c.channel_id} />
                  <input type="hidden" name="enabled" value={String(!c.enabled)} />
                  <SubmitButton data-row-focus size="sm" variant="outline" pendingText={c.enabled ? "Desactivando…" : "Activando…"}>
                    {c.enabled ? "Desactivar" : "Activar"}
                    <span className="sr-only"> {c.name}</span>
                  </SubmitButton>
                </RowForm>
                <RowForm action={removeChannel} name="removeChannel" row={c.channel_id} label={c.name}>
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
                </RowForm>
              </div>
              <RowNote row={c.channel_id} at="end" />
            </li>
          ))}
        </ul>
        </RowList>
        {/* Also around the title: with the last request gone, what was done is still said. */}
        <RowList stamp={randomUUID()} headingId="canales">
        {(requests.data as Request[]).length > 0 && (
          <>
            <h3 className="font-medium">Pendientes de resolver</h3>
            <ul className="flex flex-col gap-2">
              {(requests.data as Request[]).map((r) => (
                // Focused as a whole: its only button cancels the request.
                <li key={r.handle} data-row={r.handle} data-row-focus tabIndex={-1} className="flex flex-wrap items-center gap-3 rounded-sm text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <RowNote row={r.handle} at="start" />
                  <span>
                    {r.handle} ({r.name}) · pedido {formatDateTime(r.requested_at)}
                    {r.last_error && <span className="text-destructive"> · {r.last_error}</span>}
                  </span>
                  <RowForm action={cancelChannelRequest} name="cancelChannelRequest" row={r.handle} label={r.handle}>
                    <input type="hidden" name="handle" value={r.handle} />
                    <SubmitButton size="sm" variant="outline" pendingText="Cancelando…">
                      Cancelar<span className="sr-only"> {r.handle}</span>
                    </SubmitButton>
                  </RowForm>
                  <RowNote row={r.handle} at="end" />
                </li>
              ))}
            </ul>
          </>
        )}
        </RowList>
        <Card>
          <CardContent>
            <form key={newChannel.draft?.nonce ?? ""} action={requestChannel} noValidate className="flex flex-col gap-4">
              <p className="font-medium">Añadir canal</p>
              <FormError state={newChannel} />
              <div className="flex flex-wrap items-start gap-4">
                <TextField state={newChannel} name="handle" label="Handle" placeholder="@canal" help="El @ del canal en YouTube; con él se busca el canal." />
                <TextField state={newChannel} name="name" label="Nombre" help="Cómo se llama el canal en este panel." />
              </div>
              <TextareaField
                state={newChannel}
                name="review_note"
                label="Motivo de admisión (criterio legal: noticias, homebrew o documentación; nada de piratería)"
                rows={2}
                help="Deja constancia de por qué este canal es legal; no se publica en la web."
              />
              <p className="text-xs text-muted-foreground">El canal aparece en la lista en la próxima lectura de YouTube (como mucho, 1 h).</p>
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
        <RowList stamp={randomUUID()} headingId="catalogos">
        <ul className="flex flex-col gap-2">
          {(catalogs.data as Catalog[]).map((c) => {
            const state = formState(draft, formKey("catalog", c.id));
            return (
              <li key={c.id} data-row={c.id} className="flex flex-col gap-1">
                <RowNote row={c.id} at="start" />
                <details key={state.draft?.nonce ?? ""} className="rounded-md border" open={!!state.draft}>
                  <summary className={SUMMARY}>
                    <span className="sr-only">Editar catálogo </span>
                    <span>{c.name}</span>
                    <code className="text-xs font-normal text-muted-foreground">{c.id}</code>
                    <Badge variant={c.enabled ? "secondary" : "outline"}>{c.enabled ? "Activo" : "Desactivado"}</Badge>
                    <span className="min-w-0 text-xs font-normal break-all text-muted-foreground">{c.repo}/{c.path}</span>
                  </summary>
                  <div className="flex flex-col gap-4 border-t p-3">
                    <CatalogForm state={state} catalog={c} />
                    <RowForm action={removeCatalog} name="removeCatalog" row={c.id} label={c.name} className="border-t pt-4">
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
                    </RowForm>
                  </div>
                </details>
                {c.last_error && <p className="text-xs break-words text-destructive">✗ Error de {c.id}: {c.last_error}</p>}
                <RowNote row={c.id} at="end" />
              </li>
            );
          })}
        </ul>
        </RowList>
        <h3 className="font-medium">Nuevo catálogo</h3>
        <Card>
          <CardContent>
            <CatalogForm state={newCatalog} />
          </CardContent>
        </Card>
      </section>
    </>
  );
}

/** SPEC006 / RF16 — Sources of the alerts: YouTube channels and homebrew catalogs. */
export default function SourcesSettingsPage({ searchParams }: PageProps<"/admin/ajustes/fuentes">) {
  return (
    <>
      <SettingsNav current="fuentes" />
      <h1 className="text-2xl font-semibold">Fuentes</h1>
      <nav aria-label="Secciones de la página">
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {[["canales", "Canales"], ["catalogos", "Catálogos"]].map(([id, text]) => (
            <li key={id}>
              <SectionLink href={`#${id}`} className="underline underline-offset-4">{text}</SectionLink>
            </li>
          ))}
        </ul>
      </nav>
      <Suspense fallback={null}>
        <Flash searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Cargando…</p>}>
        <AdminGate>{() => <Sources searchParams={searchParams} />}</AdminGate>
      </Suspense>
    </>
  );
}
