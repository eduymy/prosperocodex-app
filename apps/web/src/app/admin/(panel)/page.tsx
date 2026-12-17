import { Suspense } from "react";
import { AdminGate } from "@/components/admin/gate";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getAdminSupabase } from "@/lib/admin/supabase";
import { isStale, todayMadrid } from "@/lib/admin/firmware";
import { ACTIONS_URL, formatDateTime, formatDuration } from "@/lib/admin/format";

const JOBS = ["github-sync", "github-discover", "firmware-sync", "catalog-sync", "youtube-sync", "alerts-build"];

type Run = {
  job: string;
  status: string;
  started_at: string;
  finished_at: string | null;
  items_seen: number;
  items_upserted: number;
  error: string | null;
};

async function Summary() {
  const supabase = await getAdminSupabase();
  const [runs, pending, sensitive, requests, catalogs, channels, repos, signals, fwInfo, fwEntries] = await Promise.all([
    Promise.all(
      JOBS.map((job) =>
        supabase
          .from("ingestion_runs")
          .select("job, status, started_at, finished_at, items_seen, items_upserted, error")
          .eq("job", job)
          .order("started_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
      ),
    ),
    supabase.from("github_candidates").select("id", { count: "exact", head: true }).eq("state", "pending"),
    supabase.from("github_candidates").select("id", { count: "exact", head: true }).eq("state", "pending").eq("sensitive", true),
    supabase.from("youtube_channel_requests").select("handle", { count: "exact", head: true }),
    supabase.from("catalog_sources").select("id", { count: "exact", head: true }).not("last_error", "is", null),
    supabase.from("youtube_channels").select("channel_id", { count: "exact", head: true }).not("last_error", "is", null),
    supabase.from("github_repos").select("id", { count: "exact", head: true }).eq("tracked", true).not("sync_error", "is", null),
    supabase.from("firmware_signals").select("entry_id", { count: "exact", head: true }),
    supabase.from("firmware_info").select("stale_after_days").maybeSingle(),
    supabase.from("firmware_compat").select("verified_at"),
  ]);
  const today = todayMadrid();
  const staleDays = (fwInfo.data as { stale_after_days: number } | null)?.stale_after_days ?? 30;
  const stale = fwEntries.error ? null : ((fwEntries.data ?? []) as { verified_at: string }[]).filter((e) => isStale(e.verified_at, today, staleDays)).length;

  const counters: [string, number | null, string][] = [
    ["Candidatos pendientes", pending.count, `${sensitive.count ?? 0} sensibles`],
    ["Canales pendientes de resolver", requests.count, "los resuelve youtube-sync"],
    ["Fuentes con error", (catalogs.count ?? 0) + (channels.count ?? 0), "catálogos y canales"],
    ["Repos con error de sincronización", repos.count, "github-sync"],
    ["Señales de firmware pendientes", signals.count, "releases que declaran otro rango"],
    ["Entradas de la matriz desfasadas", stale, `verificadas hace más de ${staleDays} días`],
  ];

  return (
    <>
      <section aria-labelledby="pendiente" className="flex flex-col gap-3">
        <h2 id="pendiente" className="text-lg font-semibold">Pendiente</h2>
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {counters.map(([name, value, hint]) => (
            <Card key={name}>
              <CardContent className="flex flex-col gap-1">
                <dt className="text-sm text-muted-foreground">{name}</dt>
                <dd className="text-2xl font-semibold">{value ?? "—"}</dd>
                <dd className="text-xs text-muted-foreground">{hint}</dd>
              </CardContent>
            </Card>
          ))}
        </dl>
      </section>

      <section aria-labelledby="ingestas" className="flex flex-col gap-3">
        <h2 id="ingestas" className="text-lg font-semibold">Últimas ingestas</h2>
        <p className="text-sm text-muted-foreground">
          Para lanzar una ingesta a mano, usa{" "}
          <a href={ACTIONS_URL} rel="noopener noreferrer" className="underline underline-offset-2">
            GitHub Actions
          </a>
          .
        </p>
        <Table regionLabel="Tabla de últimas ingestas">
          <TableHeader>
            <TableRow>
              <TableHead>Job</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead>Inicio</TableHead>
              <TableHead>Duración</TableHead>
              <TableHead>Vistos / escritos</TableHead>
              <TableHead>Error</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {runs.map((r, i) => {
              const run = r.data as Run | null;
              return (
                <TableRow key={JOBS[i]} className="align-top">
                  <TableCell className="font-mono">{JOBS[i]}</TableCell>
                  <TableCell>
                    {run ? ({ success: "✓ Correcto", error: "✗ Error", running: "… En curso" } as Record<string, string>)[run.status] ?? run.status : "Sin ejecuciones"}
                  </TableCell>
                  <TableCell>{run ? formatDateTime(run.started_at) : "—"}</TableCell>
                  <TableCell>{run ? formatDuration(run.started_at, run.finished_at) : "—"}</TableCell>
                  <TableCell>{run ? `${run.items_seen} / ${run.items_upserted}` : "—"}</TableCell>
                  <TableCell className="max-w-md break-words whitespace-normal text-destructive">{run?.error ?? ""}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </section>
    </>
  );
}

/** SPEC006 / RF12 — Status of the ingestions and what is waiting for review. */
export default function AdminHome() {
  return (
    <>
      <h1 className="text-2xl font-semibold">Resumen</h1>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Cargando…</p>}>
        <AdminGate>{() => <Summary />}</AdminGate>
      </Suspense>
    </>
  );
}
