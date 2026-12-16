import { Suspense } from "react";
import { deleteTextQuery, deleteTopicGroup, saveDiscoverySettings, saveTextQuery, saveTopicGroup } from "../../actions";
import { Flash } from "@/components/admin/flash";
import { AdminGate } from "@/components/admin/gate";
import { button, card, danger, input, label, muted, secondary } from "@/components/admin/ui";
import { getAdminSupabase } from "@/lib/admin/supabase";

type Group = { name: string; sensitive: boolean; topics: string[]; enabled: boolean };
type Query = { id: string; query: string; enabled: boolean };

function GroupForm({ group }: { group?: Group }) {
  return (
    <form action={saveTopicGroup} className={card}>
      {group && <input type="hidden" name="original_name" value={group.name} />}
      <div className="flex flex-wrap gap-3">
        <label className={label}>
          Nombre
          <input className={input} name="name" defaultValue={group?.name} required pattern="[a-z0-9]+(-[a-z0-9]+)*" />
        </label>
        <label className="flex items-center gap-1 text-sm">
          <input type="checkbox" name="sensitive" defaultChecked={group?.sensitive} /> Sensible (juegos, dumpers, trucos)
        </label>
        <label className="flex items-center gap-1 text-sm">
          <input type="checkbox" name="enabled" defaultChecked={group?.enabled ?? true} /> Activo
        </label>
      </div>
      <label className={label}>
        Topics (separados por espacios o comas; a+b busca repos con los dos)
        <textarea className={input} name="topics" rows={2} defaultValue={group?.topics.join(", ")} required />
      </label>
      <div>
        <button className={group ? secondary : button}>{group ? "Guardar grupo" : "Crear grupo"}</button>
      </div>
    </form>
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
        <form action={saveDiscoverySettings} className={card}>
          <div className="flex flex-wrap gap-3">
            {fields.map(([name, text]) => (
              <label key={name} className={label}>
                {text}
                <input className={input} name={name} type="number" min={0} defaultValue={s[name]} required />
              </label>
            ))}
          </div>
          <div>
            <button className={button}>Guardar ajustes</button>
          </div>
        </form>
      </section>

      <section aria-labelledby="grupos" className="flex flex-col gap-3">
        <h2 id="grupos" className="text-lg font-semibold">Grupos de topics</h2>
        <p className={muted}>Una búsqueda por topic. Los repos de grupos sensibles se marcan para revisarlos con más cuidado.</p>
        {(groups.data as Group[]).map((g) => (
          <div key={g.name} className="flex flex-col gap-2">
            <GroupForm group={g} />
            <form action={deleteTopicGroup}>
              <input type="hidden" name="name" value={g.name} />
              <button className={danger}>Borrar grupo {g.name}</button>
            </form>
          </div>
        ))}
        <h3 className="font-medium">Nuevo grupo</h3>
        <GroupForm />
      </section>

      <section aria-labelledby="textos" className="flex flex-col gap-3">
        <h2 id="textos" className="text-lg font-semibold">Búsquedas de texto</h2>
        <p className={muted}>Para repos sin topics. Se añaden solos fork:false y la actividad reciente.</p>
        <ul className="flex flex-col gap-2">
          {(queries.data as Query[]).map((q) => (
            <li key={q.id} className="flex flex-wrap items-end gap-2">
              <form action={saveTextQuery} className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="id" value={q.id} />
                <label className={label}>
                  Búsqueda
                  <input className={`${input} w-80`} name="query" defaultValue={q.query} required />
                </label>
                <label className="flex items-center gap-1 text-sm">
                  <input type="checkbox" name="enabled" defaultChecked={q.enabled} /> Activa
                </label>
                <button className={secondary}>Guardar</button>
              </form>
              <form action={deleteTextQuery}>
                <input type="hidden" name="id" value={q.id} />
                <button className={danger}>Borrar</button>
              </form>
            </li>
          ))}
        </ul>
        <form action={saveTextQuery} className="flex flex-wrap items-end gap-2">
          <label className={label}>
            Nueva búsqueda
            <input className={`${input} w-80`} name="query" placeholder="ps5 payload in:name,description" required />
          </label>
          <input type="hidden" name="enabled" value="on" />
          <button className={button}>Añadir</button>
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
      <Suspense fallback={<p className="text-sm text-neutral-500">Cargando…</p>}>
        <AdminGate>{() => <Discovery />}</AdminGate>
      </Suspense>
    </>
  );
}
