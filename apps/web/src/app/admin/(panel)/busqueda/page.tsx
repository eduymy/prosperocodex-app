import { Suspense } from "react";
import { saveSearchSettings } from "../../actions";
import { Flash } from "@/components/admin/flash";
import { AdminGate } from "@/components/admin/gate";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SubmitButton } from "@/components/ui/submit-button";
import { getAdminSupabase } from "@/lib/admin/supabase";

type Name =
  | "w_text"
  | "w_vector"
  | "rrf_k"
  | "decay_half_life_days"
  | "decay_floor"
  | "stale_warning_days"
  | "max_chunks_per_doc"
  | "chunk_max_tokens"
  | "chunk_overlap_tokens"
  | "index_max_calls_per_run"
  | "llm_firmware_max_calls_per_run";

type Field = { name: Name; label: string; step: string; min: number; max?: number; help: string };

const GROUPS: { title: string; fields: Field[] }[] = [
  {
    title: "Ranking de resultados",
    fields: [
      { name: "w_text", label: "Peso del texto", step: "0.01", min: 0, max: 1, help: "Importancia de la búsqueda por palabras. Con el peso del vector debe sumar 1." },
      { name: "w_vector", label: "Peso del vector", step: "0.01", min: 0, max: 1, help: "Importancia de la búsqueda por significado (embeddings). Con el peso del texto debe sumar 1." },
      { name: "rrf_k", label: "Constante RRF (k)", step: "1", min: 1, max: 1000, help: "Suaviza la fusión de las dos listas: con un k alto, la posición pesa menos." },
    ],
  },
  {
    title: "Antigüedad",
    fields: [
      { name: "decay_half_life_days", label: "Vida media (días)", step: "0.01", min: 0.01, max: 9999, help: "Cada tantos días, un fragmento pierde la mitad de su puntuación por antigüedad." },
      { name: "decay_floor", label: "Suelo de la antigüedad (0–1)", step: "0.01", min: 0, max: 1, help: "Factor mínimo: una fuente muy antigua nunca baja de esta fracción de su puntuación." },
      { name: "stale_warning_days", label: "Avisar a partir de (días)", step: "1", min: 1, max: 3650, help: "Si la mejor fuente es más antigua, la respuesta lo avisa." },
    ],
  },
  {
    title: "Fragmentos",
    fields: [
      { name: "max_chunks_per_doc", label: "Máximo por documento", step: "1", min: 1, max: 20, help: "Fragmentos de un mismo documento que pueden aparecer en los resultados." },
      { name: "chunk_max_tokens", label: "Tamaño (tokens)", step: "1", min: 1, max: 8000, help: "Longitud máxima de cada fragmento. Se aplica al reindexar." },
      { name: "chunk_overlap_tokens", label: "Solape (tokens)", step: "1", min: 0, max: 8000, help: "Tokens compartidos entre fragmentos contiguos. Debe ser menor que el tamaño." },
    ],
  },
  {
    title: "Indexación",
    fields: [
      { name: "index_max_calls_per_run", label: "Llamadas de embeddings por ejecución", step: "1", min: 1, max: 100000, help: "Tope de llamadas al proveedor de embeddings en cada ejecución del indexador." },
      { name: "llm_firmware_max_calls_per_run", label: "Llamadas de firmware con IA por ejecución", step: "1", min: 0, max: 100000, help: "Tope de llamadas a la IA para estimar el firmware de un documento. 0 la desactiva." },
    ],
  },
];

const COLUMNS = GROUPS.flatMap((g) => g.fields.map((f) => f.name)).join(", ");

async function Settings() {
  const supabase = await getAdminSupabase();
  const { data, error } = await supabase.from("search_settings").select(COLUMNS).eq("id", 1).maybeSingle();
  if (error || !data) return <p role="alert">No se han podido cargar los ajustes de búsqueda.</p>;
  const values = data as unknown as Record<Name, number>;
  return (
    <Card>
      <CardContent>
        <form action={saveSearchSettings} className="flex flex-col gap-6">
          <p className="text-sm text-muted-foreground">
            Estos ajustes los usan el buscador y el indexador. Un cambio de tamaño o solape de los fragmentos se aplica a los
            documentos que se reindexen a partir de ahora.
          </p>
          {GROUPS.map((group) => (
            <fieldset key={group.title} className="flex flex-col gap-3">
              <legend className="mb-3 text-base font-semibold">{group.title}</legend>
              <div className="flex flex-wrap gap-x-6 gap-y-4">
                {group.fields.map((f) => (
                  <div key={f.name} className="flex w-64 flex-col gap-1.5">
                    <Label htmlFor={f.name}>{f.label}</Label>
                    <Input
                      id={f.name}
                      name={f.name}
                      type="number"
                      step={f.step}
                      min={f.min}
                      max={f.max}
                      defaultValue={values[f.name]}
                      required
                      aria-describedby={`${f.name}-help`}
                    />
                    <p id={`${f.name}-help`} className="text-xs text-muted-foreground">
                      {f.help}
                    </p>
                  </div>
                ))}
              </div>
            </fieldset>
          ))}
          <div>
            <SubmitButton pendingText="Guardando…">Guardar ajustes</SubmitButton>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

/** SPEC007 / RF5 — Settings of the hybrid search and the indexer. */
export default function SearchSettingsPage({ searchParams }: PageProps<"/admin/busqueda">) {
  return (
    <>
      <h1 className="text-2xl font-semibold">Ajustes de búsqueda</h1>
      <Suspense fallback={null}>
        <Flash searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Cargando…</p>}>
        <AdminGate>{() => <Settings />}</AdminGate>
      </Suspense>
    </>
  );
}
