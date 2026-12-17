import type { ReactNode } from "react";
import { Suspense } from "react";
import { deleteTextQuery, deleteTopicGroup, saveDiscoverySettings, saveTextQuery, saveTopicGroup } from "../../actions";
import { Flash } from "@/components/admin/flash";
import { AdminGate } from "@/components/admin/gate";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SubmitButton } from "@/components/ui/submit-button";
import { Textarea } from "@/components/ui/textarea";
import { getAdminSupabase } from "@/lib/admin/supabase";

type Group = { name: string; sensitive: boolean; topics: string[]; enabled: boolean };
type Query = { id: string; query: string; enabled: boolean };

// A <label> that wraps its control: no ids needed, so it works in repeated rows.
const FIELD = "flex-col items-start gap-1.5 leading-snug";
const CHECK = "min-h-6 gap-2 font-normal leading-snug";
const checkbox = "size-5 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2";

function GroupForm({ group, children }: { group?: Group; children?: ReactNode }) {
  return (
    <Card>
      <CardContent>
        <form action={saveTopicGroup} role="group" aria-label={group ? `Grupo ${group.name}` : "Nuevo grupo"} className="flex flex-col gap-4">
          {group && <input type="hidden" name="original_name" value={group.name} />}
          <div className="flex flex-wrap items-end gap-3">
            <Label className={FIELD}>
              Nombre
              <Input name="name" defaultValue={group?.name} required pattern="[a-z0-9]+(-[a-z0-9]+)*" />
            </Label>
            <Label className={CHECK}>
              <input type="checkbox" name="sensitive" defaultChecked={group?.sensitive} className={checkbox} /> Sensible (juegos, dumpers, trucos)
            </Label>
            <Label className={CHECK}>
              <input type="checkbox" name="enabled" defaultChecked={group?.enabled ?? true} className={checkbox} /> Activo
            </Label>
          </div>
          <Label className={FIELD}>
            Topics (separados por espacios o comas; a+b busca repos con los dos)
            <Textarea name="topics" rows={2} defaultValue={group?.topics.join(", ")} required />
          </Label>
          <div>
            <SubmitButton variant={group ? "outline" : "default"} pendingText={group ? "Guardando…" : "Creando…"}>
              {group ? `Guardar grupo ${group.name}` : "Crear grupo"}
            </SubmitButton>
          </div>
        </form>
        {children}
      </CardContent>
    </Card>
  );
}

async function Discovery() {
  const supabase = await getAdminSupabase();
  const [settings, groups, queries] = await Promise.all([
    supabase.from("github_discovery_settings").select("max_age_days, max_results_per_query, min_stars, summary_limit").eq("id", 1).maybeSingle(),
    supabase.from("github_topic_groups").select("name, sensitive, topics, enabled").order("name"),
    supabase.from("github_text_queries").select("id, query, enabled").order("query"),
  ]);
  if (settings.error || groups.error || queries.error || !settings.data) {
    return <p role="alert">No se ha podido cargar la configuración de descubrimiento.</p>;
  }
  const s = settings.data;
  const fields: [keyof typeof s, string][] = [
    ["max_age_days", "Antigüedad máxima (días)"],
    ["max_results_per_query", "Resultados por búsqueda"],
    ["min_stars", "Estrellas mínimas"],
    ["summary_limit", "Candidatos en el resumen"],
  ];
  return (
    <>
      <section aria-labelledby="ajustes" className="flex flex-col gap-3">
        <h2 id="ajustes" className="text-lg font-semibold">Ajustes</h2>
        <Card>
          <CardContent>
            <form action={saveDiscoverySettings} className="flex flex-col gap-4">
              <div className="flex flex-wrap gap-3">
                {fields.map(([name, text]) => (
                  <Label key={name} className={FIELD}>
                    {text}
                    <Input name={name} type="number" min={0} defaultValue={s[name]} required />
                  </Label>
                ))}
              </div>
              <div>
                <SubmitButton pendingText="Guardando…">Guardar ajustes</SubmitButton>
              </div>
            </form>
          </CardContent>
        </Card>
      </section>

      <section aria-labelledby="grupos" className="flex flex-col gap-3">
        <h2 id="grupos" className="text-lg font-semibold">Grupos de topics</h2>
        <p className="text-sm text-muted-foreground">Una búsqueda por topic. Los repos de grupos sensibles se marcan para revisarlos con más cuidado.</p>
        {(groups.data as Group[]).map((g) => (
          <GroupForm key={g.name} group={g}>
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
          </GroupForm>
        ))}
        <h3 className="font-medium">Nuevo grupo</h3>
        <GroupForm />
      </section>

      <section aria-labelledby="textos" className="flex flex-col gap-3">
        <h2 id="textos" className="text-lg font-semibold">Búsquedas de texto</h2>
        <p className="text-sm text-muted-foreground">Para repos sin topics. Se añaden solos fork:false y la actividad reciente.</p>
        <ul className="flex flex-col gap-2">
          {(queries.data as Query[]).map((q) => (
            <li key={q.id} className="flex flex-wrap items-end gap-2 border-b pb-3">
              <form action={saveTextQuery} className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="id" value={q.id} />
                <Label className={FIELD}>
                  Búsqueda
                  <Input className="w-full sm:w-80" aria-label={`Búsqueda ${q.query}`} name="query" defaultValue={q.query} required />
                </Label>
                <Label className={`${CHECK} h-8`}>
                  <input type="checkbox" name="enabled" defaultChecked={q.enabled} className={checkbox} /> Activa<span className="sr-only"> {q.query}</span>
                </Label>
                <SubmitButton variant="outline" pendingText="Guardando…" aria-label={`Guardar búsqueda ${q.query}`}>
                  Guardar
                </SubmitButton>
              </form>
              <form action={deleteTextQuery}>
                <input type="hidden" name="id" value={q.id} />
                <ConfirmDialog itemLabel={`la búsqueda «${q.query}»`} confirmText="Borrar búsqueda" pendingText="Borrando…" aria-label={`Borrar búsqueda ${q.query}`}>
                  Borrar
                </ConfirmDialog>
              </form>
            </li>
          ))}
        </ul>
        <form action={saveTextQuery} className="flex flex-wrap items-end gap-2">
          <Label className={FIELD}>
            Nueva búsqueda
            <Input className="w-full sm:w-80" name="query" placeholder="ps5 payload in:name,description" required />
          </Label>
          <input type="hidden" name="enabled" value="on" />
          <SubmitButton pendingText="Añadiendo…">Añadir</SubmitButton>
        </form>
      </section>
    </>
  );
}

/** SPEC006 / RF15 — How github-discover finds candidates. */
export default function DiscoveryPage({ searchParams }: PageProps<"/admin/descubrimiento">) {
  return (
    <>
      <h1 className="text-2xl font-semibold">Descubrimiento de GitHub</h1>
      <Suspense fallback={null}>
        <Flash searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Cargando…</p>}>
        <AdminGate>{() => <Discovery />}</AdminGate>
      </Suspense>
    </>
  );
}
