/** SPEC008 / RF6 — Pure helpers of the transcription summary of `/admin/actividad`. */

export const STATUSES = ["done", "pending", "skipped", "failed"] as const;
export type TranscriptStatus = (typeof STATUSES)[number];

export const STATUS_LABEL: Record<TranscriptStatus, string> = {
  done: "Hechas",
  pending: "Pendientes",
  skipped: "Saltadas",
  failed: "Fallidas",
};

/** `kind` values written by the worker (workers/index/transcripts.py). */
export const USAGE_KIND_MINUTES = "transcript_minutes";
export const USAGE_KIND_EMBEDDINGS = "transcript_embeddings";

const REASON_LABEL: Record<string, string> = {
  too_long: "Vídeo demasiado largo para los topes",
  live: "Emisión en directo o programada",
  provider_error: "Error del proveedor de IA",
  bad_timestamp: "Marcas de tiempo no válidas",
  unordered: "Segmentos desordenados",
  out_of_range: "Segmentos fuera de la duración del vídeo",
  empty: "Transcripción vacía",
  low_coverage: "Cobertura baja (no llega al final del vídeo)",
  too_few_words: "Muy pocas palabras (vídeo sin voz)",
};

export const reasonLabel = (reason: string | null): string =>
  reason ? (REASON_LABEL[reason] ?? reason) : "Sin motivo registrado";

export type TranscriptRow = {
  video_id: string;
  status: string;
  reason: string | null;
  attempts: number;
  updated_at: string;
  title: string | null;
  source_url: string | null;
};

export type TranscriptSummary = {
  total: number;
  counts: Record<TranscriptStatus, number>;
  reasons: { status: "skipped" | "failed"; reason: string | null; label: string; count: number }[];
  recent: TranscriptRow[];
};

/** Counts by status, reasons of the skipped and failed (most frequent first) and the latest cases. */
export function summarizeTranscripts(rows: TranscriptRow[], recentLimit = 8): TranscriptSummary {
  const counts: Record<TranscriptStatus, number> = { done: 0, pending: 0, skipped: 0, failed: 0 };
  const byReason = new Map<string, { status: "skipped" | "failed"; reason: string | null; count: number }>();
  for (const row of rows) {
    if (!(STATUSES as readonly string[]).includes(row.status)) continue;
    const status = row.status as TranscriptStatus;
    counts[status] += 1;
    if (status === "skipped" || status === "failed") {
      const key = `${status}:${row.reason ?? ""}`;
      const entry = byReason.get(key) ?? { status, reason: row.reason, count: 0 };
      entry.count += 1;
      byReason.set(key, entry);
    }
  }
  const reasons = [...byReason.values()]
    .sort((a, b) => b.count - a.count || a.status.localeCompare(b.status))
    .map((r) => ({ ...r, label: reasonLabel(r.reason) }));
  const recent = rows
    .filter((r) => r.status === "skipped" || r.status === "failed")
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    .slice(0, recentLimit);
  return { total: counts.done + counts.pending + counts.skipped + counts.failed, counts, reasons, recent };
}

/** Pacific day (YYYY-MM-DD), the one Google's quota and the worker use. */
export function pacificDay(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export type UsageRow = { day: string; kind: string; amount: number };

/** Amount spent on `day` for `kind` (0 if there is no row). */
export function usageOf(rows: UsageRow[], day: string, kind: string): number {
  return rows.find((r) => r.day === day && r.kind === kind)?.amount ?? 0;
}

/** Share of the cap already spent, 0–100 (a cap of 0 counts as full if anything was spent). */
export function percentOf(used: number, cap: number): number {
  if (cap <= 0) return used > 0 ? 100 : 0;
  return Math.min(100, Math.round((used / cap) * 100));
}

/** SPEC020 / RF1 — The counts in one plain sentence. */
export function transcriptHeadline({ total, counts }: Pick<TranscriptSummary, "total" | "counts">): string {
  if (total === 0) return "Todavía no hay ningún vídeo transcrito ni en cola.";
  const parts = [
    `${counts.done} ${counts.done === 1 ? "transcrito" : "transcritos"}`,
    `${counts.pending} en espera`,
    `${counts.skipped} ${counts.skipped === 1 ? "saltado" : "saltados"}`,
    `${counts.failed} con error`,
  ];
  return `De ${total} ${total === 1 ? "vídeo" : "vídeos"}: ${parts.join(", ")}.`;
}
