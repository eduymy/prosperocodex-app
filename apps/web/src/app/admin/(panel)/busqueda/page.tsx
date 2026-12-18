import { Suspense } from "react";
import { saveSearchSettings } from "../../actions";
import { Flash } from "@/components/admin/flash";
import { AdminGate } from "@/components/admin/gate";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SubmitButton } from "@/components/ui/submit-button";
import { getAdminSupabase } from "@/lib/admin/supabase";
import { formatDateTime } from "@/lib/admin/format";
import {
  STATUSES,
  STATUS_LABEL,
  USAGE_KIND_EMBEDDINGS,
  USAGE_KIND_MINUTES,
  pacificDay,
  percentOf,
  reasonLabel,
  summarizeTranscripts,
  usageOf,
  type TranscriptRow,
  type UsageRow,
} from "@/lib/admin/transcripts";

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

/** SPEC008 / D3 and RF5. Minimums are the CHECKs of the database. */
const TRANSCRIPT_FIELDS: Field[] = [
  { name: "transcript_max_minutes_per_day", label: "Minutos de vídeo al día", step: "1", min: 1, max: 100000, help: "Minutos de vídeo que se transcriben cada día (día del Pacífico). Al llegar al tope se espera al día siguiente." },
  { name: "transcript_max_embeddings_per_day", label: "Embeddings de transcripción al día", step: "1", min: 0, max: 1000000, help: "Fragmentos de transcripción que se indexan cada día. Deja margen para el resto del índice. 0 los detiene." },
  { name: "transcript_max_video_minutes", label: "Minutos máximos por vídeo", step: "1", min: 1, max: 10000, help: "Los vídeos más largos se saltan y quedan marcados como saltados." },
  { name: "transcript_max_attempts", label: "Intentos por vídeo", step: "1", min: 1, max: 100, help: "Veces que se reintenta un vídeo que falla antes de dejarlo como fallido." },
];

const COLUMNS = [...GROUPS.flatMap((g) => g.fields), ...TRANSCRIPT_FIELDS].map((f) => f.name).join(", ") + ", transcripts_enabled";

function NumberField({ field: f, value }: { field: Field; value: number }) {
  return (
    <div className="flex w-64 flex-col gap-1.5">
      <Label htmlFor={f.name}>{f.label}</Label>
      <Input
        id={f.name}
        name={f.name}
        type="number"
        step={f.step}
        min={f.min}
        max={f.max}
        defaultValue={value}
        required
        aria-describedby={`${f.name}-help`}
      />
      <p id={`${f.name}-help`} className="text-xs text-muted-foreground">
        {f.help}
      </p>
    </div>
  );
}

function Meter({ label, used, cap }: { label: string; used: number; cap: number }) {
  const pct = percentOf(used, cap);
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-sm">
        <span className="font-medium">{label}:</span> {used} de {cap}
        {used >= cap && cap > 0 ? " (tope alcanzado)" : ""}
      </p>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-valuetext={`${used} de ${cap}`}
        className="h-2 w-full max-w-sm overflow-hidden rounded-full bg-muted"
      >
        <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

type TranscriptQueryRow = Omit<TranscriptRow, "title" | "source_url"> & {
  documents: { title: string | null; source_url: string | null } | null;
};

/** SPEC008 / RF6 — Status of the transcriptions and today's spend against the limits. */
async function TranscriptSummary() {
  const supabase = await getAdminSupabase();
  const day = pacificDay();
  const [transcripts, usage, caps] = await Promise.all([
    supabase
      .from("video_transcripts")
      .select("video_id, status, reason, attempts, updated_at, documents(title, source_url)")
      .order("updated_at", { ascending: false })
      .limit(1000),
    supabase.from("ai_daily_usage").select("day, kind, amount").eq("day", day),
    supabase
      .from("search_settings")
      .select("transcript_max_minutes_per_day, transcript_max_embeddings_per_day")
      .eq("id", 1)
      .maybeSingle(),
  ]);
  if (transcripts.error || usage.error || caps.error || !caps.data) {
    return <p role="alert">No se ha podido cargar el resumen de transcripciones.</p>;
  }
  const rows: TranscriptRow[] = ((transcripts.data ?? []) as unknown as TranscriptQueryRow[]).map(({ documents, ...r }) => ({
    ...r,
    title: documents?.title ?? null,
    source_url: documents?.source_url ?? null,
  }));
  const summary = summarizeTranscripts(rows);
  const spent = (usage.data ?? []) as UsageRow[];
  return (
    <Card>
      <CardContent className="flex flex-col gap-6">
        <h2 className="text-base font-semibold">Resumen de transcripciones</h2>

        <section aria-labelledby="tr-spend" className="flex flex-col gap-3">
          <h3 id="tr-spend" className="text-sm font-semibold">
            Gasto de hoy ({day}, día del Pacífico)
          </h3>
          <Meter label="Minutos de vídeo" used={usageOf(spent, day, USAGE_KIND_MINUTES)} cap={caps.data.transcript_max_minutes_per_day} />
          <Meter
            label="Embeddings de transcripción"
            used={usageOf(spent, day, USAGE_KIND_EMBEDDINGS)}
            cap={caps.data.transcript_max_embeddings_per_day}
          />
        </section>

        <section aria-labelledby="tr-status" className="flex flex-col gap-3">
          <h3 id="tr-status" className="text-sm font-semibold">
            Vídeos por estado
          </h3>
          {summary.total === 0 ? (
            <p className="text-sm text-muted-foreground">
              Todavía no hay transcripciones: el indexador las creará en su próxima ejecución, si están activadas.
            </p>
          ) : (
            <ul className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
              {STATUSES.map((st) => (
                <li key={st}>
                  <span className="font-medium">{STATUS_LABEL[st]}:</span> {summary.counts[st]}
                </li>
              ))}
            </ul>
          )}
        </section>

        {summary.reasons.length > 0 && (
          <section aria-labelledby="tr-reasons" className="flex flex-col gap-3">
            <h3 id="tr-reasons" className="text-sm font-semibold">
              Motivos de las saltadas y fallidas
            </h3>
            <Table regionLabel="Motivos de las transcripciones saltadas y fallidas">
              <TableHeader>
                <TableRow>
                  <TableHead>Estado</TableHead>
                  <TableHead>Motivo</TableHead>
                  <TableHead className="text-right">Vídeos</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {summary.reasons.map((r) => (
                  <TableRow key={`${r.status}:${r.reason ?? ""}`}>
                    <TableCell>{STATUS_LABEL[r.status]}</TableCell>
                    <TableCell className="min-w-48">{r.label}</TableCell>
                    <TableCell className="text-right">{r.count}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </section>
        )}

        {summary.recent.length > 0 && (
          <section aria-labelledby="tr-recent" className="flex flex-col gap-3">
            <h3 id="tr-recent" className="text-sm font-semibold">
              Últimos casos
            </h3>
            <Table regionLabel="Últimas transcripciones saltadas o fallidas">
              <TableHeader>
                <TableRow>
                  <TableHead>Vídeo</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead>Motivo</TableHead>
                  <TableHead>Intentos</TableHead>
                  <TableHead>Actualizado</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {summary.recent.map((r) => (
                  <TableRow key={r.video_id}>
                    <TableCell className="min-w-56 max-w-xs whitespace-normal">
                      {r.source_url ? (
                        <a href={r.source_url} className="underline underline-offset-4" target="_blank" rel="noreferrer">
                          {r.title ?? r.video_id}
                          <span className="sr-only"> (se abre en otra pestaña)</span>
                        </a>
                      ) : (
                        (r.title ?? r.video_id)
                      )}
                    </TableCell>
                    <TableCell>{STATUS_LABEL[r.status as "skipped" | "failed"]}</TableCell>
                    <TableCell className="min-w-48 whitespace-normal">{reasonLabel(r.reason)}</TableCell>
                    <TableCell>{r.attempts}</TableCell>
                    <TableCell>{formatDateTime(r.updated_at)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </section>
        )}
      </CardContent>
    </Card>
  );
}

async function Settings() {
  const supabase = await getAdminSupabase();
  const { data, error } = await supabase.from("search_settings").select(COLUMNS).eq("id", 1).maybeSingle();
  if (error || !data) return <p role="alert">No se han podido cargar los ajustes de búsqueda.</p>;
  const values = data as unknown as Record<Name, number> & { transcripts_enabled: boolean };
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
                  <NumberField key={f.name} field={f} value={values[f.name]} />
                ))}
              </div>
            </fieldset>
          ))}
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-3 text-base font-semibold">Transcripciones de vídeo</legend>
            <div className="flex flex-col gap-1">
              <Label htmlFor="transcripts_enabled" className="min-h-6 gap-2 font-normal leading-snug">
                <input
                  id="transcripts_enabled"
                  type="checkbox"
                  name="transcripts_enabled"
                  defaultChecked={values.transcripts_enabled}
                  aria-describedby="transcripts_enabled-help"
                  className="size-5 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2"
                />
                Transcribir los vídeos de los canales
              </Label>
              <p id="transcripts_enabled-help" className="max-w-prose text-xs text-muted-foreground">
                Al apagarlo se dejan de transcribir vídeos y /buscar deja de mostrar resultados de transcripción (las
                transcripciones ya guardadas se conservan).
              </p>
            </div>
            <div className="flex flex-wrap gap-x-6 gap-y-4">
              {TRANSCRIPT_FIELDS.map((f) => (
                <NumberField key={f.name} field={f} value={values[f.name]} />
              ))}
            </div>
          </fieldset>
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
        <AdminGate>
          {() => (
            <>
              <Settings />
              <TranscriptSummary />
            </>
          )}
        </AdminGate>
      </Suspense>
    </>
  );
}
