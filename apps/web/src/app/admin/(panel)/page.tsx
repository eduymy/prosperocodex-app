import { Suspense } from "react";
import { AdminGate } from "@/components/admin/gate";
import { card, muted } from "@/components/admin/ui";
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
            <div key={name} className={card}>
              <dt className="text-sm text-neutral-600 dark:text-neutral-300">{name}</dt>
              <dd className="text-2xl font-semibold">{value ?? "—"}</dd>
              <dd className="text-xs text-neutral-500">{hint}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="ingestas" className="flex flex-col gap-3">
        <h2 id="ingestas" className="text-lg font-semibold">Últimas ingestas</h2>
        <p className={muted}>
          Para lanzar una ingesta a mano, usa{" "}
          <a href={ACTIONS_URL} rel="noopener noreferrer" className="underline underline-offset-2">
            GitHub Actions
          </a>
          .
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-neutral-800">
                <th className="py-2 pr-4">Job</th>
                <th className="py-2 pr-4">Estado</th>
                <th className="py-2 pr-4">Inicio</th>
                <th className="py-2 pr-4">Duración</th>
                <th className="py-2 pr-4">Vistos / escritos</th>
                <th className="py-2">Error</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((r, i) => {
                const run = r.data as Run | null;
                return (
                  <tr key={JOBS[i]} className="border-b border-neutral-100 align-top dark:border-neutral-900">
                    <td className="py-2 pr-4 font-mono">{JOBS[i]}</td>
                    <td className="py-2 pr-4">
                      {run ? ({ success: "✓ Correcto", error: "✗ Error", running: "… En curso" } as Record<string, string>)[run.status] ?? run.status : "Sin ejecuciones"}
                    </td>
                    <td className="py-2 pr-4">{run ? formatDateTime(run.started_at) : "—"}</td>
                    <td className="py-2 pr-4">{run ? formatDuration(run.started_at, run.finished_at) : "—"}</td>
                    <td className="py-2 pr-4">{run ? `${run.items_seen} / ${run.items_upserted}` : "—"}</td>
                    <td className="max-w-md py-2 break-words text-red-800 dark:text-red-300">{run?.error ?? ""}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

/** SPEC006 / RF12 — Status of the ingestions and what is waiting for review. */
export default function AdminHome() {
  return (
    <>
      <h1 className="text-2xl font-semibold">Resumen</h1>
      <Suspense fallback={<p className="text-sm text-neutral-500">Cargando…</p>}>
        <AdminGate>{() => <Summary />}</AdminGate>
      </Suspense>
    </>
  );
}
