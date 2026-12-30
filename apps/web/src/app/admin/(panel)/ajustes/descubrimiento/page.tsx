import { Suspense } from "react";
import { deleteTextQuery, deleteTopicGroup, saveDiscoverySettings, saveTextQuery, saveTopicGroup } from "@/app/admin/actions/settings";
import { Flash } from "@/components/admin/flash";
import { AdminGate } from "@/components/admin/gate";
import { Advanced, CheckField, FormError, SUMMARY, TextareaField, TextField } from "@/components/admin/settings/fields";
import { readDraft } from "@/components/admin/settings/read-draft";
import { SettingsNav } from "@/components/admin/settings/settings-nav";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { SubmitButton } from "@/components/ui/submit-button";
import { formKey, formState, type FormState } from "@/lib/admin/form-draft";
import { getAdminSupabase } from "@/lib/admin/supabase";

type Group = { name: string; sensitive: boolean; topics: string[]; enabled: boolean };
type Query = { id: string; query: string; enabled: boolean };

const QUERY_HELP = "Lo que se busca en GitHub; los forks, los repos archivados y los que no cumplen los límites de abajo quedan fuera.";

function GroupForm({ state, group }: { state: FormState; group?: Group }) {
  return (
    <form
      key={`${state.draft?.nonce ?? ""}${JSON.stringify(group ?? null)}`}
      action={saveTopicGroup}
      noValidate
      role="group"
      aria-label={group ? `Grupo ${group.name}` : "Nuevo grupo"}
      className="flex flex-col gap-4"
    >
      {group && <input type="hidden" name="original_name" value={group.name} />}
      <FormError state={state} />
      <div className="flex flex-wrap items-start gap-4">
        <TextField state={state} name="name" label="Nombre" saved={group?.name} help="Para reconocer el grupo, en minúsculas y con guiones." />
        <CheckField
          state={state}
          name="sensitive"
          label="Sensible (juegos, dumpers, trucos)"
          saved={group?.sensitive ?? false}
          help="Sus candidatos se marcan como sensibles y salen primero para revisarlos con cuidado."
        />
        <CheckField state={state} name="enabled" label="Activo" saved={group?.enabled ?? true} help="Desactivado, sus topics dejan de buscarse." />
      </div>
      <TextareaField
        state={state}
        name="topics"
        label="Topics (separados por espacios o comas)"
        rows={2}
        saved={group?.topics.join(", ")}
        help="Se hace una búsqueda en GitHub por cada topic; con a+b solo salen los repos que tengan los dos."
      />
      <div>
        <SubmitButton variant={group ? "outline" : "default"} pendingText={group ? "Guardando…" : "Creando…"}>
          {group ? `Guardar grupo ${group.name}` : "Crear grupo"}
        </SubmitButton>
      </div>
    </form>
  );
}

async function Discovery({ searchParams }: { searchParams: PageProps<"/admin/ajustes/descubrimiento">["searchParams"] }) {
  const supabase = await getAdminSupabase();
  const draft = await readDraft(searchParams);
  const [settings, groups, queries] = await Promise.all([
    supabase.from("github_discovery_settings").select("max_age_days, max_results_per_query, min_stars, summary_limit, queue_min_stars, sensitive_terms, lure_phrases").eq("id", 1).maybeSingle(),
    supabase.from("github_topic_groups").select("name, sensitive, topics, enabled").order("name"),
    supabase.from("github_text_queries").select("id, query, enabled").order("query"),
  ]);
  if (settings.error || groups.error || queries.error || !settings.data) {
    return <p role="alert">No se ha podido cargar la configuración de descubrimiento.</p>;
  }
  const s = settings.data;
  const fields: ["max_age_days" | "max_results_per_query" | "min_stars" | "summary_limit", string, string][] = [
    ["max_age_days", "Antigüedad máxima (días)", "Solo se proponen repos con cambios subidos en los últimos días que pongas."],
    ["max_results_per_query", "Resultados por búsqueda", "Cuántos repos se leen como máximo en cada búsqueda."],
    ["min_stars", "Estrellas mínimas para buscar", "Qué se encuentra: las búsquedas en GitHub descartan los repos con menos estrellas. No decide qué llega a la cola."],
    ["summary_limit", "Candidatos en el resumen", "Cuántos candidatos nuevos lista el resumen de cada ejecución en GitHub."],
  ];
  const settingsForm = formState(draft, formKey("discovery"));
  const newGroup = formState(draft, formKey("group"));
  const newQuery = formState(draft, formKey("query"));
  return (
    <>
      <section aria-labelledby="grupos" className="flex flex-col gap-3">
        <h2 id="grupos" className="text-lg font-semibold">Grupos de topics</h2>
        <ul className="flex flex-col gap-2">
          {(groups.data as Group[]).map((g) => {
            const state = formState(draft, formKey("group", g.name));
            return (
              <li key={g.name}>
                <details key={state.draft?.nonce ?? ""} className="rounded-md border" open={!!state.draft}>
                  <summary className={SUMMARY}>
                    <span className="sr-only">Editar </span>
                    <span>{g.name}</span>
                    <Badge variant={g.enabled ? "secondary" : "outline"}>{g.enabled ? "Activo" : "Desactivado"}</Badge>
                    {g.sensitive && <Badge variant="outline">Sensible</Badge>}
                    <span className="min-w-0 text-xs font-normal break-words text-muted-foreground">{g.topics.join(", ")}</span>
                  </summary>
                  <div className="flex flex-col gap-4 border-t p-3">
                    <GroupForm state={state} group={g} />
                    <form action={deleteTopicGroup} className="border-t pt-4">
                      <input type="hidden" name="name" value={g.name} />
                      <ConfirmDialog
                        itemLabel={`el grupo de topics ${g.name}`}
                        confirmText="Borrar grupo"
                        pendingText="Borrando…"
                      >
                        Borrar grupo {g.name}
                      </ConfirmDialog>
                    </form>
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
        <h3 className="font-medium">Nuevo grupo</h3>
        <Card>
          <CardContent>
            <GroupForm state={newGroup} />
          </CardContent>
        </Card>
      </section>

      <section aria-labelledby="textos" className="flex flex-col gap-3">
        <h2 id="textos" className="text-lg font-semibold">Búsquedas de texto</h2>
        <p className="text-sm text-muted-foreground">Sirven para encontrar repos sin topics.</p>
        <ul className="flex flex-col gap-2">
          {(queries.data as Query[]).map((q) => {
            const state = formState(draft, formKey("query", q.id));
            return (
              <li key={q.id}>
                <details key={state.draft?.nonce ?? ""} className="rounded-md border" open={!!state.draft}>
                  <summary className={SUMMARY}>
                    <span className="sr-only">Editar búsqueda </span>
                    <code className="min-w-0 break-all">{q.query}</code>
                    <Badge variant={q.enabled ? "secondary" : "outline"}>{q.enabled ? "Activa" : "Desactivada"}</Badge>
                  </summary>
                  <div className="flex flex-col gap-4 border-t p-3">
                    <form key={`${state.draft?.nonce ?? ""}${JSON.stringify(q)}`} action={saveTextQuery} noValidate className="flex flex-col gap-3">
                      <input type="hidden" name="id" value={q.id} />
                      <FormError state={state} />
                      <TextField
                        state={state}
                        name="query"
                        label={<>Búsqueda<span className="sr-only"> {q.query}</span></>}
                        wrapper="sm:w-96"
                        saved={q.query}
                        help={QUERY_HELP}
                      />
                      <CheckField
                        state={state}
                        name="enabled"
                        label={<>Activa<span className="sr-only"> {q.query}</span></>}
                        saved={q.enabled}
                        help="Desactivada, deja de buscarse."
                      />
                      <div>
                        <SubmitButton variant="outline" pendingText="Guardando…" aria-label={`Guardar búsqueda ${q.query}`}>
                          Guardar
                        </SubmitButton>
                      </div>
                    </form>
                    <form action={deleteTextQuery} className="border-t pt-4">
                      <input type="hidden" name="id" value={q.id} />
                      <ConfirmDialog itemLabel={`la búsqueda «${q.query}»`} confirmText="Borrar búsqueda" pendingText="Borrando…" aria-label={`Borrar búsqueda ${q.query}`}>
                        Borrar
                      </ConfirmDialog>
                    </form>
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
        <form key={newQuery.draft?.nonce ?? ""} action={saveTextQuery} noValidate className="flex flex-col gap-3">
          <FormError state={newQuery} />
          <TextField state={newQuery} name="query" label="Nueva búsqueda" wrapper="sm:w-96" placeholder="ps5 payload in:name,description" help={QUERY_HELP} />
          <input type="hidden" name="enabled" value="on" />
          <div>
            <SubmitButton pendingText="Añadiendo…">Añadir</SubmitButton>
          </div>
        </form>
      </section>

      <section aria-labelledby="ajustes" className="flex flex-col gap-3">
        <h2 id="ajustes" className="text-lg font-semibold">Cola de candidatos y límites de la búsqueda</h2>
        <form key={`${settingsForm.draft?.nonce ?? ""}${JSON.stringify(s)}`} action={saveDiscoverySettings} noValidate className="flex flex-col gap-4">
          <FormError state={settingsForm} />
          <TextField
            state={settingsForm}
            name="queue_min_stars"
            label="Estrellas para entrar en la cola"
            help={`Qué llega a la cola: un candidato con menos se queda en espera. Si lo bajas, vuelven los que ya lleguen. No cambia lo que se busca: eso lo decide «Estrellas mínimas para buscar» (en Avanzado, ahora ${s.min_stars}).`}
            type="number"
            min={0}
            max={100000}
            saved={s.queue_min_stars}
          />
          <TextareaField
            state={settingsForm}
            name="sensitive_terms"
            label="Términos sensibles (uno por línea)"
            help="Detectan tiendas y apps de descargas del catálogo: no se siguen solas, van a la cola como sensibles. Hasta 100, de 3 a 100 caracteres; se comparan como palabras completas."
            rows={6}
            saved={s.sensitive_terms.join("\n")}
          />
          <TextareaField
            state={settingsForm}
            name="lure_phrases"
            label="Frases de cebo (una por línea)"
            help="Un repo cuya descripción tenga una de estas frases queda en espera, tenga las estrellas que tenga. Hasta 100, de 3 a 100 caracteres."
            rows={4}
            saved={s.lure_phrases.join("\n")}
          />
          <Advanced state={settingsForm} names={fields.map(([name]) => name)} context="de la búsqueda">
            <div className="flex flex-wrap items-start gap-4">
              {fields.map(([name, label, help]) => (
                <TextField key={name} state={settingsForm} name={name} label={label} help={help} type="number" min={0} saved={s[name]} />
              ))}
            </div>
          </Advanced>
          <div>
            <SubmitButton pendingText="Guardando…">Guardar ajustes</SubmitButton>
          </div>
        </form>
      </section>
    </>
  );
}

/** SPEC006 / RF15 — How github-discover finds candidates. */
export default function DiscoveryPage({ searchParams }: PageProps<"/admin/ajustes/descubrimiento">) {
  return (
    <>
      <SettingsNav current="descubrimiento" />
      <h1 className="text-2xl font-semibold">Descubrimiento</h1>
      <Suspense fallback={null}>
        <Flash searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Cargando…</p>}>
        <AdminGate>{() => <Discovery searchParams={searchParams} />}</AdminGate>
      </Suspense>
    </>
  );
}
