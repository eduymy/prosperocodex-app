import { Suspense } from "react";
import { saveSearchSettings } from "@/app/admin/actions/settings";
import { Flash } from "@/components/admin/flash";
import { AdminGate } from "@/components/admin/gate";
import { Advanced, CheckField, FormError, TextField } from "@/components/admin/settings/fields";
import { readDraft } from "@/components/admin/settings/read-draft";
import { SettingsNav } from "@/components/admin/settings/settings-nav";
import { Card, CardContent } from "@/components/ui/card";
import { SubmitButton } from "@/components/ui/submit-button";
import { formKey, formState, type FormState } from "@/lib/admin/form-draft";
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
  | "llm_firmware_max_calls_per_run"
  | "transcript_max_minutes_per_day"
  | "transcript_max_embeddings_per_day"
  | "transcript_max_video_minutes"
  | "transcript_max_attempts";

type Field = { name: Name; label: string; step: string; min: number; max?: number; help: string };

/** In view. */
const BASIC_FIELDS: Field[] = [
  { name: "stale_warning_days", label: "Avisar a partir de (días)", step: "1", min: 1, max: 3650, help: "Si la mejor fuente de una búsqueda es más antigua, se avisa a quien busca." },
  { name: "max_chunks_per_doc", label: "Máximo por documento", step: "1", min: 1, max: 20, help: "Cuántos trozos de un mismo texto pueden salir en una búsqueda." },
];

/** Folded under "Avanzado" (D3). */
const GROUPS: { title: string; fields: Field[] }[] = [
  {
    title: "Orden de los resultados",
    fields: [
      { name: "w_text", label: "Peso del texto", step: "0.01", min: 0, max: 1, help: "Cuánto cuenta que coincidan las palabras. Con el peso del vector debe sumar 1." },
      { name: "w_vector", label: "Peso del vector", step: "0.01", min: 0, max: 1, help: "Cuánto cuenta que coincida el significado. Con el peso del texto debe sumar 1." },
      { name: "rrf_k", label: "Constante RRF (k)", step: "1", min: 1, max: 1000, help: "Cuanto mayor, menos diferencia hay entre salir primero o décimo en cada una de las dos búsquedas." },
    ],
  },
  {
    title: "Antigüedad",
    fields: [
      { name: "decay_half_life_days", label: "Vida media (días)", step: "0.01", min: 0.01, max: 9999, help: "Cada tantos días de antigüedad, un resultado puntúa la mitad." },
      { name: "decay_floor", label: "Suelo de la antigüedad (0–1)", step: "0.01", min: 0, max: 1, help: "Lo mínimo que conserva una fuente muy antigua: con 0,3 nunca puntúa menos del 30 %." },
    ],
  },
  {
    title: "Fragmentos",
    fields: [
      { name: "chunk_max_tokens", label: "Tamaño (tokens)", step: "1", min: 1, max: 8000, help: "Longitud máxima de cada trozo de texto. Al cambiarlo, el indexador vuelve a trocear todo." },
      { name: "chunk_overlap_tokens", label: "Solape (tokens)", step: "1", min: 0, max: 8000, help: "Cuánto texto repiten dos trozos seguidos. Menor que el tamaño; al cambiarlo se trocea todo de nuevo." },
    ],
  },
  {
    title: "Indexación",
    fields: [
      { name: "index_max_calls_per_run", label: "Llamadas de embeddings por ejecución", step: "1", min: 1, max: 100000, help: "Tope de peticiones a la IA para preparar la búsqueda en cada pasada; lo que falte queda para la siguiente." },
      { name: "llm_firmware_max_calls_per_run", label: "Llamadas de firmware con IA por ejecución", step: "1", min: 0, max: 100000, help: "Tope de textos en los que la IA estima el firmware en cada pasada. Con 0 no estima." },
    ],
  },
];

/** SPEC008 / D3 and RF5. Minimums are the CHECKs of the database. */
const TRANSCRIPT_FIELDS: Field[] = [
  { name: "transcript_max_minutes_per_day", label: "Minutos de vídeo al día", step: "1", min: 1, max: 100000, help: "Minutos de vídeo que se transcriben cada día (día del Pacífico). Al llegar al tope se espera al día siguiente." },
  { name: "transcript_max_embeddings_per_day", label: "Embeddings de transcripción al día", step: "1", min: 0, max: 1000000, help: "Trozos de transcripción que entran en la búsqueda cada día. Con 0 no entra ninguno nuevo." },
  { name: "transcript_max_video_minutes", label: "Minutos máximos por vídeo", step: "1", min: 1, max: 10000, help: "Los vídeos más largos se saltan y quedan marcados como saltados." },
  { name: "transcript_max_attempts", label: "Intentos por vídeo", step: "1", min: 1, max: 100, help: "Veces que se reintenta un vídeo que falla antes de dejarlo como fallido." },
];

const ADVANCED_FIELDS = [...GROUPS.flatMap((g) => g.fields), ...TRANSCRIPT_FIELDS];

const COLUMNS = [...BASIC_FIELDS, ...ADVANCED_FIELDS].map((f) => f.name).join(", ") + ", transcripts_enabled";

function NumberField({ state, field: f, value }: { state: FormState; field: Field; value: number }) {
  return (
    <TextField state={state} name={f.name} label={f.label} help={f.help} type="number" step={f.step} min={f.min} max={f.max} saved={value} />
  );
}

async function Settings({ searchParams }: { searchParams: PageProps<"/admin/ajustes/busqueda">["searchParams"] }) {
  const supabase = await getAdminSupabase();
  const draft = await readDraft(searchParams);
  const { data, error } = await supabase.from("search_settings").select(COLUMNS).eq("id", 1).maybeSingle();
  if (error || !data) return <p role="alert">No se han podido cargar los ajustes de búsqueda.</p>;
  const values = data as unknown as Record<Name, number> & { transcripts_enabled: boolean };
  const state = formState(draft, formKey("search"));
  const number = (f: Field) => <NumberField key={f.name} state={state} field={f} value={values[f.name]} />;
  return (
    <Card>
      <CardContent>
        <form key={`${state.draft?.nonce ?? ""}${JSON.stringify(values)}`} action={saveSearchSettings} noValidate className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground">Estos ajustes los usan el buscador y el indexador.</p>
          <FormError state={state} />
          <div className="flex flex-wrap items-start gap-4">{BASIC_FIELDS.map(number)}</div>
          <CheckField
            state={state}
            name="transcripts_enabled"
            label="Transcribir los vídeos de los canales"
            wrapper="sm:w-full"
            saved={values.transcripts_enabled}
            help="Al apagarlo se dejan de transcribir vídeos y /buscar deja de mostrar resultados de transcripción (las transcripciones ya guardadas se conservan)."
          />
          <Advanced state={state} names={ADVANCED_FIELDS.map((f) => f.name)} context="de la búsqueda">
            {[...GROUPS, { title: "Transcripciones de vídeo", fields: TRANSCRIPT_FIELDS }].map((group) => (
              <fieldset key={group.title} className="flex flex-col gap-3">
                <legend className="mb-3 text-base font-semibold">{group.title}</legend>
                <div className="flex flex-wrap items-start gap-4">{group.fields.map(number)}</div>
              </fieldset>
            ))}
          </Advanced>
          <div>
            <SubmitButton pendingText="Guardando…">Guardar ajustes</SubmitButton>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

/** SPEC007 / RF5 — Settings of the hybrid search and the indexer. */
export default function SearchSettingsPage({ searchParams }: PageProps<"/admin/ajustes/busqueda">) {
  return (
    <>
      <SettingsNav current="busqueda" />
      <h1 className="text-2xl font-semibold">Búsqueda</h1>
      <Suspense fallback={null}>
        <Flash searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Cargando…</p>}>
        <AdminGate>{() => <Settings searchParams={searchParams} />}</AdminGate>
      </Suspense>
    </>
  );
}
