import { randomUUID } from "node:crypto";
import { Suspense } from "react";
import { saveAlertSettings, setAlertHidden } from "@/app/admin/actions/settings";
import { Flash } from "@/components/admin/flash";
import { AdminGate } from "@/components/admin/gate";
import { DayDetails } from "@/components/admin/day-details";
import { AlertSummaryWindow } from "@/components/admin/settings/alert-summary-window";
import { RowForm, RowList, RowNote } from "@/components/admin/row-actions";
import { SectionLink } from "@/components/admin/section-link";
import { Advanced, CheckGroup, FormError, SUMMARY, TextareaField, TextField } from "@/components/admin/settings/fields";
import { readDraft } from "@/components/admin/settings/read-draft";
import { AlertTypesSection, type AlertTypeRow } from "@/components/admin/settings/alert-types-section";
import { SettingsNav } from "@/components/admin/settings/settings-nav";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { SubmitButton } from "@/components/ui/submit-button";
import { formatTime, groupActiveAlerts } from "@/lib/admin/active-alerts";
import { currentSummary, summariesByAlert, type SummaryRow } from "@/lib/admin/alert-summaries";
import { formKey, formState } from "@/lib/admin/form-draft";
import { fetchAll } from "@/lib/admin/review";
import { getAdminSupabase } from "@/lib/admin/supabase";
import { selectorOptions } from "@/lib/categories";
import { getCategories } from "@/lib/get-categories";
import { cn } from "@/lib/utils";

type Settings = {
  alert_ttl_days: number;
  half_life_hours: number;
  first_run_days: number;
  youtube_max_results: number;
  release_alert_categories: string[];
  ps5_terms: string[];
  other_platform_terms: string[];
};
type AlertRow = { dedupe_key: string; type: string; title: string; source_name: string; source_url: string; published_at: string; hidden: boolean; subject_kind: string | null; subject_key: string | null };

async function Alerts({ searchParams }: { searchParams: PageProps<"/admin/ajustes/alertas">["searchParams"] }) {
  const supabase = await getAdminSupabase();
  const draft = await readDraft(searchParams);
  const cats = await getCategories();
  const now = new Date();
  const [settings, types, alerts, summaryRows] = await Promise.all([
    supabase.from("alert_settings").select("alert_ttl_days, half_life_hours, first_run_days, youtube_max_results, release_alert_categories, ps5_terms, other_platform_terms").eq("id", 1).maybeSingle(),
    supabase.from("alert_types").select("type, label, icon, tone, keywords, phrases, priority, weight, enabled, builtin"),
    fetchAll<AlertRow>((from, to) =>
      supabase
        .from("alerts")
        .select("dedupe_key, type, title, source_name, source_url, published_at, hidden, subject_kind, subject_key")
        .eq("active", true)
        .gt("expires_at", now.toISOString())
        .order("published_at", { ascending: false })
        .order("dedupe_key")
        .range(from, to),
    ).catch(() => null),
    // SPEC035: the whole table, crossed in memory, so no URL carries hundreds of keys.
    fetchAll<SummaryRow>((from, to) =>
      supabase.from("alert_summaries").select("kind, subject_key, ai_text, manual_text").order("kind").order("subject_key").range(from, to),
    ).catch(() => null),
  ]);
  if (settings.error || types.error || !alerts || !summaryRows || !settings.data || !cats.ok) {
    return <p role="alert">No se ha podido cargar la configuración de alertas.</p>;
  }
  const s = settings.data as Settings;
  // Active categories, plus the disabled ones that are already checked (D6).
  const alertCategories = [
    ...selectorOptions(cats.categories),
    ...s.release_alert_categories.flatMap((slug) => selectorOptions(cats.categories, slug).filter((o) => o.disabled)),
  ];

  const settingsForm = formState(draft, formKey("alerts"));
  // The alert just hidden or shown with the plain form: its day starts open.
  const params = await searchParams;
  const focus = typeof params.alerta === "string" ? params.alerta : undefined;
  const days = groupActiveAlerts(alerts, now, focus);
  const summaries = summariesByAlert(alerts, summaryRows);
  const stamp = randomUUID();
  // Without a border: with one in every row, two buttons weigh more than the alert.
  const editClass = cn(buttonVariants({ variant: "ghost", size: "sm" }), "underline underline-offset-4");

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

      <AlertTypesSection types={types.data as AlertTypeRow[]} alerts={alerts} draft={draft} params={params} />

      <section aria-labelledby="activas" className="flex flex-col gap-3">
        <h2 id="activas" className="text-lg font-semibold">Alertas activas</h2>
        <p className="text-sm text-muted-foreground">
          Ocultar una alerta la quita de la web; puedes volver a mostrarla. Su descripción sale bajo el título: la escrita a mano manda sobre la automática.
        </p>
        {days.length === 0 && <p className="text-sm">No hay alertas activas.</p>}
        <RowList stamp={stamp} headingId="activas">
          <div className="flex flex-col gap-2">
            {days.map((day) => (
              <DayDetails key={day.key} open={day.open}>
                <summary className={SUMMARY}>
                  <span>{day.title}</span>
                  <span className="text-xs font-normal text-muted-foreground">{day.summary}</span>
                </summary>
                <ul className="flex flex-col border-t px-3">
                  {day.alerts.map((a) => {
                    // The alerts of the radar have no subject: nothing to show or to edit.
                    const summary = summaries.get(a.dedupe_key);
                    const current = summary && currentSummary(summary);
                    return (
                      <li
                        key={a.dedupe_key}
                        id={`alerta-${a.dedupe_key}`}
                        data-row={a.dedupe_key}
                        className="flex scroll-mt-4 flex-wrap items-center gap-2 border-b py-2 last:border-b-0"
                      >
                        <RowNote row={a.dedupe_key} at="start" />
                        <div className="flex min-w-0 flex-1 basis-60 flex-col gap-1">
                          <span className="text-sm wrap-anywhere">
                            <span className="text-xs font-medium">{(types.data as AlertTypeRow[]).find((t) => t.type === a.type)?.label ?? a.type}:</span>{" "}
                            <a href={a.source_url} rel="noopener noreferrer" className="font-medium underline-offset-4 hover:underline">
                              {a.title}
                            </a>{" "}
                            <span className="text-xs text-muted-foreground">
                              · {a.source_name} · <time dateTime={a.published_at}>{formatTime(a.published_at)}</time>
                            </span>
                            {a.hidden && <Badge variant="outline" className="ml-1">Oculta</Badge>}
                          </span>
                          {summary && (
                            <p className="text-[0.8125rem] leading-snug wrap-anywhere text-muted-foreground">
                              {current ? (
                                <>
                                  {current.text}{" "}
                                  {/* Written by hand is the exception, so it is the one that stands out. */}
                                  <span className={cn("inline-block text-xs", current.origin === "Escrita a mano" && "font-semibold text-foreground")}>
                                    · {current.origin}
                                  </span>
                                </>
                              ) : (
                                "Sin descripción en español"
                              )}
                            </p>
                          )}
                        </div>
                        {summary && (
                          <AlertSummaryWindow
                            id={`alert-summary-${a.dedupe_key}`}
                            alertTitle={a.title}
                            summary={summary}
                            href={`/admin/ajustes/alertas?${new URLSearchParams({ alerta: a.dedupe_key })}#alerta-${encodeURIComponent(a.dedupe_key)}`}
                            stamp={stamp}
                            className={editClass}
                          />
                        )}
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
                    );
                  })}
                </ul>
              </DayDetails>
            ))}
          </div>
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
