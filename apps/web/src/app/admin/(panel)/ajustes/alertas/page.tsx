import { randomUUID } from "node:crypto";
import { Suspense } from "react";
import { saveAlertSettings, saveAlertType, setAlertHidden } from "@/app/admin/actions/settings";
import { Flash } from "@/components/admin/flash";
import { AdminGate } from "@/components/admin/gate";
import { RowForm, RowList, RowNote } from "@/components/admin/row-actions";
import { SectionLink } from "@/components/admin/section-link";
import { Advanced, CheckField, CheckGroup, FormError, SUMMARY, TextareaField, TextField } from "@/components/admin/settings/fields";
import { readDraft } from "@/components/admin/settings/read-draft";
import { SettingsNav } from "@/components/admin/settings/settings-nav";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { SubmitButton } from "@/components/ui/submit-button";
import { formKey, formState } from "@/lib/admin/form-draft";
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
type AlertRow = { dedupe_key: string; type: string; title: string; source_name: string; source_url: string; published_at: string; hidden: boolean };

async function Alerts({ searchParams }: { searchParams: PageProps<"/admin/ajustes/alertas">["searchParams"] }) {
  const supabase = await getAdminSupabase();
  const draft = await readDraft(searchParams);
  const cats = await getCategories();
  const [settings, types, alerts] = await Promise.all([
    supabase.from("alert_settings").select("alert_ttl_days, half_life_hours, first_run_days, youtube_max_results, release_alert_categories, ps5_terms, other_platform_terms").eq("id", 1).maybeSingle(),
    supabase.from("alert_types").select("type, label, weight, keywords, enabled").order("weight", { ascending: false }),
    supabase
      .from("alerts")
      .select("dedupe_key, type, title, source_name, source_url, published_at, hidden")
      .eq("active", true)
      .gt("expires_at", new Date().toISOString())
      .order("published_at", { ascending: false })
      .limit(100),
  ]);
  if ([settings, types, alerts].some((r) => r.error) || !settings.data || !cats.ok) {
    return <p role="alert">No se ha podido cargar la configuración de alertas.</p>;
  }
  const s = settings.data as Settings;
  // Active categories, plus the disabled ones that are already checked (D6).
  const alertCategories = [
    ...selectorOptions(cats.categories),
    ...s.release_alert_categories.flatMap((slug) => selectorOptions(cats.categories, slug).filter((o) => o.disabled)),
  ];

  const settingsForm = formState(draft, formKey("alerts"));

  return (
    <>
      <section aria-labelledby="ajustes" className="flex flex-col gap-3">
        <h2 id="ajustes" className="text-lg font-semibold">Reglas</h2>
        <Card>
          <CardContent>
            <form key={`${settingsForm.draft?.nonce ?? ""}${JSON.stringify(s)}`} action={saveAlertSettings} noValidate className="flex flex-col gap-4">
              <FormError state={settingsForm} />
              <TextField
                state={settingsForm}
                name="alert_ttl_days"
                label="Días que dura una alerta"
                type="number"
                min={1}
                max={365}
                saved={s.alert_ttl_days}
                help="Pasados esos días desde su publicación, la alerta deja de verse."
              />
              <CheckGroup
                state={settingsForm}
                name="release_alert_categories"
                legend="Categorías cuyas releases generan alerta"
                help="Cada versión nueva de un repo seguido de estas categorías aparece en Alertas."
                options={alertCategories}
                saved={s.release_alert_categories}
              />
              <div className="grid gap-4 md:grid-cols-2">
                <TextareaField
                  state={settingsForm}
                  name="ps5_terms"
                  label="Términos de PS5 (uno por línea)"
                  rows={4}
                  saved={s.ps5_terms.join("\n")}
                  help="Si un título los menciona, se considera de PS5 aunque nombre también otra consola."
                />
                <TextareaField
                  state={settingsForm}
                  name="other_platform_terms"
                  label="Otras plataformas, fuera de alcance (uno por línea)"
                  rows={4}
                  saved={s.other_platform_terms.join("\n")}
                  help="Los vídeos y apps de catálogo cuyo título o nombre mencione una de estas, y no PS5, se descartan."
                />
              </div>
              <Advanced state={settingsForm} names={["half_life_hours", "first_run_days", "youtube_max_results"]} context="de las reglas de alertas">
                <div className="flex flex-wrap items-start gap-4">
                  <TextField
                    state={settingsForm}
                    name="half_life_hours"
                    label="Vida media del orden (horas)"
                    type="number"
                    step="0.01"
                    min={0.01}
                    saved={s.half_life_hours}
                    help="Cada tantas horas una alerta pierde la mitad de su fuerza y baja en la lista; con un número menor, lo nuevo sube antes."
                  />
                  <TextField
                    state={settingsForm}
                    name="first_run_days"
                    label="Antigüedad máxima de vídeos (días)"
                    type="number"
                    min={1}
                    max={365}
                    saved={s.first_run_days}
                    help="Los vídeos publicados hace más días no se recogen."
                  />
                  <TextField
                    state={settingsForm}
                    name="youtube_max_results"
                    label="Vídeos leídos por canal"
                    type="number"
                    min={1}
                    max={50}
                    saved={s.youtube_max_results}
                    help="Cuántos de los últimos vídeos de cada canal se revisan en cada pasada."
                  />
                </div>
              </Advanced>
              <div>
                <SubmitButton pendingText="Guardando…">Guardar ajustes</SubmitButton>
              </div>
            </form>
          </CardContent>
        </Card>
      </section>

      <section aria-labelledby="tipos" className="flex flex-col gap-3">
        <h2 id="tipos" className="text-lg font-semibold">Tipos de alerta</h2>
        <p className="text-sm text-muted-foreground">Si un texto coincide con varios tipos, gana el de mayor peso.</p>
        <ul className="flex flex-col gap-2">
          {(types.data as AlertType[]).map((t) => {
            const state = formState(draft, formKey("alert-type", t.type));
            return (
              <li key={t.type}>
                <details key={state.draft?.nonce ?? ""} className="rounded-md border" open={!!state.draft}>
                  <summary className={SUMMARY}>
                    <span className="sr-only">Editar tipo </span>
                    <span>{t.label}</span>
                    <code className="text-xs font-normal text-muted-foreground">{t.type}</code>
                    <Badge variant={t.enabled ? "secondary" : "outline"}>{t.enabled ? "Activo" : "Desactivado"}</Badge>
                    <span className="text-xs font-normal text-muted-foreground">
                      Peso {t.weight} · {t.keywords.length} {t.keywords.length === 1 ? "palabra clave" : "palabras clave"}
                    </span>
                  </summary>
                  <form
                    key={`${state.draft?.nonce ?? ""}${JSON.stringify(t)}`}
                    action={saveAlertType}
                    noValidate
                    role="group"
                    aria-label={`Tipo ${t.type}`}
                    className="flex flex-col gap-4 border-t p-3"
                  >
                    <input type="hidden" name="type" value={t.type} />
                    <FormError state={state} />
                    <div className="flex flex-wrap items-start gap-4">
                      <TextField state={state} name="label" label="Etiqueta" maxLength={60} saved={t.label} help="El nombre del tipo que ve quien lee las alertas." />
                      <CheckField
                        state={state}
                        name="enabled"
                        label={<>Activo<span className="sr-only"> {t.type}</span></>}
                        saved={t.enabled}
                        help="Desactivado, sus alertas no se muestran ni se crean nuevas."
                      />
                    </div>
                    <TextareaField
                      state={state}
                      name="keywords"
                      label="Palabras clave (una por línea)"
                      rows={3}
                      saved={t.keywords.join("\n")}
                      help="Si el título de un vídeo o una release las contiene, se le asigna este tipo; {fw} vale por una versión de firmware."
                    />
                    <Advanced state={state} names={["weight"]} context={`del tipo ${t.type}`}>
                      <TextField
                        state={state}
                        name="weight"
                        label="Peso"
                        type="number"
                        step="0.01"
                        min={0.01}
                        saved={t.weight}
                        help="Cuanto mayor, antes gana este tipo y más arriba salen sus alertas."
                      />
                    </Advanced>
                    <div>
                      <SubmitButton variant="outline" pendingText="Guardando…">
                        Guardar tipo {t.type}
                      </SubmitButton>
                    </div>
                  </form>
                </details>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="activas" className="flex flex-col gap-3">
        <h2 id="activas" className="text-lg font-semibold">Alertas activas</h2>
        <p className="text-sm text-muted-foreground">Ocultar una alerta la quita de la web; puedes volver a mostrarla.</p>
        <RowList stamp={randomUUID()} headingId="activas">
        <ul className="flex flex-col">
          {(alerts.data as AlertRow[]).map((a) => (
            <li key={a.dedupe_key} data-row={a.dedupe_key} className="flex flex-wrap items-center justify-between gap-2 border-b py-2">
              <RowNote row={a.dedupe_key} at="start" />
              <span className="text-sm">
                <span className="text-xs font-medium">{(types.data as AlertType[]).find((t) => t.type === a.type)?.label ?? a.type}:</span>{" "}
                <a href={a.source_url} rel="noopener noreferrer" className="underline-offset-4 hover:underline">
                  {a.title}
                </a>{" "}
                <span className="text-xs text-muted-foreground">
                  · {a.source_name} · {formatDateTime(a.published_at)}
                </span>
                {a.hidden && <Badge variant="outline" className="ml-1">Oculta</Badge>}
              </span>
              <RowForm action={setAlertHidden} name="setAlertHidden" row={a.dedupe_key} label={a.title}>
                <input type="hidden" name="dedupe_key" value={a.dedupe_key} />
                <input type="hidden" name="hidden" value={String(!a.hidden)} />
                <SubmitButton data-row-focus size="sm" variant="outline" pendingText={a.hidden ? "Mostrando…" : "Ocultando…"}>
                  {a.hidden ? "Mostrar" : "Ocultar"}
                  <span className="sr-only"> alerta {a.title}</span>
                </SubmitButton>
              </RowForm>
              <RowNote row={a.dedupe_key} at="end" />
            </li>
          ))}
        </ul>
        </RowList>
      </section>
    </>
  );
}

/** SPEC006 / RF16 — Alerts configuration (SPEC005) and hiding alerts. */
export default function AlertsSettingsPage({ searchParams }: PageProps<"/admin/ajustes/alertas">) {
  return (
    <>
      <SettingsNav current="alertas" />
      <h1 className="text-2xl font-semibold">Alertas</h1>
      <nav aria-label="Secciones de la página">
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {[["ajustes", "Reglas"], ["tipos", "Tipos"], ["activas", "Alertas activas"]].map(([id, text]) => (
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
        <AdminGate>{() => <Alerts searchParams={searchParams} />}</AdminGate>
      </Suspense>
    </>
  );
}
