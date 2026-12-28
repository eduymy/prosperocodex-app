import { CircleDashed, LoaderCircle } from "lucide-react";
import { HealthBadge } from "@/components/admin/health-badge";
import { TONE_CLASSES } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { JOBS, summarizeError } from "@/lib/admin/activity";
import { ACTIONS_URL, formatDateTime, formatDuration } from "@/lib/admin/format";
import { getAdminSupabase } from "@/lib/admin/supabase";

type Run = {
  status: string;
  started_at: string;
  finished_at: string | null;
  items_seen: number;
  items_upserted: number;
  error: string | null;
};

function RunStatus({ status }: { status: string | null }) {
  if (status === "success") return <HealthBadge level="ok" label="Correcto" />;
  if (status === "error") return <HealthBadge level="error" label="Ha fallado" />;
  return (
    <Badge className={TONE_CLASSES.neutral}>
      {status === "running" ? <LoaderCircle aria-hidden /> : <CircleDashed aria-hidden />}
      {status === "running" ? "En curso" : (status ?? "Sin ejecuciones")}
    </Badge>
  );
}

/** SPEC006 / RF12 — Last run of each ingestion job. */
export async function IngestionRuns() {
  const supabase = await getAdminSupabase();
  const runs = await Promise.all(
    JOBS.map(([job]) =>
      supabase
        .from("ingestion_runs")
        .select("status, started_at, finished_at, items_seen, items_upserted, error")
        .eq("job", job)
        .order("started_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ),
  );
  if (runs.every((r) => r.error)) return <p role="alert">No se han podido cargar las ingestas.</p>;

  return (
    <>
      <p className="text-sm text-muted-foreground">
        La última ejecución de cada tarea, con hora de Madrid. Para lanzar una a mano, usa{" "}
        <a href={ACTIONS_URL} rel="noopener noreferrer" className="underline underline-offset-2">
          GitHub Actions
        </a>
        .
      </p>
      <ul className="flex flex-col border-t">
        {runs.map((r, i) => {
          const [job, label] = JOBS[i];
          const run = r.data as Run | null;
          const error = summarizeError(run?.error ?? null);
          return (
            <li key={job} className="flex min-w-0 flex-col gap-1.5 border-b py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-medium">
                  {label} <span className="font-mono text-xs font-normal text-muted-foreground">{job}</span>
                </h3>
                {!r.error && <RunStatus status={run?.status ?? null} />}
              </div>
              {r.error && (
                <p role="alert" className="text-sm">
                  No se ha podido consultar esta tarea.
                </p>
              )}
              {run && (
                <p className="text-sm text-muted-foreground">
                  <time dateTime={run.started_at}>{formatDateTime(run.started_at)}</time>
                  {run.finished_at && ` · duró ${formatDuration(run.started_at, run.finished_at)}`} · {run.items_seen} vistos,{" "}
                  {run.items_upserted} guardados
                </p>
              )}
              {error && (
                <div className="flex min-w-0 flex-col gap-1 text-sm">
                  <p className="[overflow-wrap:anywhere]">
                    <strong>Error:</strong> {error.summary}
                  </p>
                  {error.full && (
                    <details>
                      <summary className="w-fit cursor-pointer rounded-sm underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
                        Ver el error completo<span className="sr-only"> de {job}</span>
                      </summary>
                      <pre className="mt-2 font-mono text-xs whitespace-pre-wrap [overflow-wrap:anywhere]">{error.full}</pre>
                    </details>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
