import type { SupabaseClient } from "@supabase/supabase-js";

export type LastRun = { job: string; status: string; finished_at: string | null };
export type Health = { db: "ok" | "error"; lastRun: LastRun | null };

/** SPEC001 / RF10 — DB connectivity and the latest worker run. */
export async function checkHealth(supabase: SupabaseClient): Promise<Health> {
  const { data, error } = await supabase
    .from("ingestion_runs")
    .select("job, status, finished_at")
    .order("started_at", { ascending: false })
    .limit(1);

  if (error) return { db: "error", lastRun: null };
  return { db: "ok", lastRun: (data?.[0] as LastRun | undefined) ?? null };
}
