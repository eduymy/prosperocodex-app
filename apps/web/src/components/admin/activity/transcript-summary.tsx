import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime } from "@/lib/admin/format";
import { getAdminSupabase } from "@/lib/admin/supabase";
import {
  STATUS_LABEL,
  USAGE_KIND_EMBEDDINGS,
  USAGE_KIND_MINUTES,
  pacificDay,
  percentOf,
  reasonLabel,
  summarizeTranscripts,
  transcriptHeadline,
  usageOf,
  type TranscriptRow,
  type UsageRow,
} from "@/lib/admin/transcripts";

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
export async function TranscriptSummary() {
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
      .select("transcripts_enabled, transcript_max_minutes_per_day, transcript_max_embeddings_per_day")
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
        <div className="flex flex-col gap-2 text-sm">
          <p>
            {caps.data.transcripts_enabled ? "La transcripción de vídeos está activada." : "La transcripción de vídeos está desactivada."}{" "}
            {transcriptHeadline(summary)}
          </p>
          <p>
            <Link
              href="/admin/ajustes/busqueda"
              className="rounded-sm underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              Ajustar las transcripciones
            </Link>
          </p>
        </div>

        <section aria-labelledby="tr-spend" className="flex flex-col gap-3">
          <h3 id="tr-spend" className="text-sm font-semibold">
            Gastado hoy ({day}; el día cambia a medianoche del Pacífico, como la cuota de la IA)
          </h3>
          <Meter label="Minutos de vídeo" used={usageOf(spent, day, USAGE_KIND_MINUTES)} cap={caps.data.transcript_max_minutes_per_day} />
          <Meter
            label="Fragmentos preparados para el buscador"
            used={usageOf(spent, day, USAGE_KIND_EMBEDDINGS)}
            cap={caps.data.transcript_max_embeddings_per_day}
          />
        </section>

        {summary.reasons.length > 0 && (
          <section aria-labelledby="tr-reasons" className="flex flex-col gap-3">
            <h3 id="tr-reasons" className="text-sm font-semibold">
              Por qué se han saltado o han fallado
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
