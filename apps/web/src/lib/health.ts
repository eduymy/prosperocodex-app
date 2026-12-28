import type { SupabaseClient } from "@supabase/supabase-js";

export type LastRun = { job: string; status: string; finished_at: string | null };
export type FinishedRun = LastRun & { started_at: string };
export type Health = {
  db: "ok" | "error";
  /** Latest run by start time, whatever its status (shown in the admin panel). */
  lastRun: LastRun | null;
  /** Latest run that is no longer `running` (status `success` or `error`). */
  lastFinished: FinishedRun | null;
};
export type HealthStatus = "ok" | "degraded" | "error";

export const HEALTH_STATUS_LABEL: Record<HealthStatus, string> = { ok: "Operativo", degraded: "Degradado", error: "Con error" };

/** SPEC014 / D5: no finished ingestion in this window means `degraded`. */
export const STALE_AFTER_MS = 48 * 60 * 60 * 1000;

/**
 * SPEC014 / D3 + D5 — global status.
 * - `error`: the database does not respond.
 * - `degraded`: the latest finished run (status != 'running') failed, or it
 *   finished more than 48 h ago, or there is none. A run still `running` is
 *   ignored, so a long run does not flip the status by itself.
 * - `ok`: otherwise. Exactly 48 h old still counts as ok.
 */
export function healthStatus(
  health: Pick<Health, "db" | "lastFinished">,
  now: Date,
): HealthStatus {
  if (health.db !== "ok") return "error";
  const run = health.lastFinished;
  if (!run || run.status !== "success") return "degraded";
  const finished = Date.parse(run.finished_at ?? run.started_at);
  if (Number.isNaN(finished) || now.getTime() - finished > STALE_AFTER_MS) return "degraded";
  return "ok";
}

/**
 * SPEC014 / RF1 — plain-text reason behind a non-ok status (admin panel). Mirrors `healthStatus`:
 * `null` when the status is `ok`.
 */
export function statusReason(health: Pick<Health, "db" | "lastFinished">, now: Date): string | null {
  if (health.db !== "ok") return "La base de datos no responde.";
  const run = health.lastFinished;
  if (!run) return "No hay ninguna ingesta terminada.";
  if (run.status !== "success") return `La última ingesta terminada (${run.job}) falló.`;
  const finished = Date.parse(run.finished_at ?? run.started_at);
  if (Number.isNaN(finished) || now.getTime() - finished > STALE_AFTER_MS) {
    return "Hace más de 48 h que no termina ninguna ingesta.";
  }
  return null;
}

/** SPEC001 / RF10 — DB connectivity and the latest worker runs. */
export async function checkHealth(supabase: SupabaseClient): Promise<Health> {
  const [last, finished] = await Promise.all([
    supabase
      .from("ingestion_runs")
      .select("job, status, finished_at")
      .order("started_at", { ascending: false })
      .limit(1),
    supabase
      .from("ingestion_runs")
      .select("job, status, finished_at, started_at")
      .neq("status", "running")
      .order("started_at", { ascending: false })
      .limit(1),
  ]);

  if (last.error || finished.error) return { db: "error", lastRun: null, lastFinished: null };
  return {
    db: "ok",
    lastRun: (last.data?.[0] as LastRun | undefined) ?? null,
    lastFinished: (finished.data?.[0] as FinishedRun | undefined) ?? null,
  };
}
