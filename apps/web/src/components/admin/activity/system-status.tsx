import { HealthBadge } from "@/components/admin/health-badge";
import { Card, CardContent } from "@/components/ui/card";
import { formatDateTime } from "@/lib/admin/format";
import { getAdminSupabase } from "@/lib/admin/supabase";
import { getHealth } from "@/lib/get-health";
import { HEALTH_STATUS_LABEL, healthStatus, statusReason } from "@/lib/health";

/** SPEC014 — Detailed status of the system (database and last finished ingestion). */
export async function SystemStatus() {
  const health = await getHealth();
  const now = new Date();
  const status = healthStatus(health, now);
  const reason = statusReason(health, now);
  // SPEC030 / RF6: repos followed on their own in the last week (`followed_at` is only for the admin).
  const supabase = await getAdminSupabase();
  const auto = await supabase
    .from("github_repos")
    .select("id", { count: "exact", head: true })
    .eq("origin", "catalog")
    .eq("tracked", true)
    .gte("followed_at", new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString());
  return (
    <section aria-labelledby="estado" className="flex flex-col gap-3">
      <h2 id="estado" className="text-lg font-semibold">Estado del sistema</h2>
      <Card>
        <CardContent className="flex flex-col gap-3">
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="flex flex-col gap-1">
              <dt className="text-sm text-muted-foreground">Global</dt>
              <dd>
                <HealthBadge level={status} label={HEALTH_STATUS_LABEL[status]} />
              </dd>
            </div>
            <div className="flex flex-col gap-1">
              <dt className="text-sm text-muted-foreground">Base de datos</dt>
              <dd>
                <HealthBadge level={health.db === "ok" ? "ok" : "error"} label={health.db === "ok" ? "Responde" : "No responde"} />
              </dd>
            </div>
            <div className="flex flex-col gap-1">
              <dt className="text-sm text-muted-foreground">Última ingesta terminada</dt>
              <dd className="flex flex-col gap-1 text-sm">
                {health.lastFinished ? (
                  <>
                    <span className="font-mono">{health.lastFinished.job}</span>
                    <HealthBadge
                      level={health.lastFinished.status === "success" ? "ok" : "error"}
                      label={health.lastFinished.status === "success" ? "Correcta" : "Con error"}
                      className="w-fit"
                    />
                    <span className="text-muted-foreground">
                      Terminó el {formatDateTime(health.lastFinished.finished_at ?? health.lastFinished.started_at)} (hora de Madrid)
                    </span>
                  </>
                ) : (
                  <span className="text-muted-foreground">Ninguna todavía</span>
                )}
                {health.lastRun?.status === "running" && (
                  <span className="text-muted-foreground">
                    En curso ahora: <span className="font-mono">{health.lastRun.job}</span>
                  </span>
                )}
              </dd>
            </div>
            <div className="flex flex-col gap-1">
              <dt className="text-sm text-muted-foreground">Repos seguidos solos en 7 días</dt>
              <dd className="text-sm">{auto.error || auto.count === null ? "No se ha podido contar" : `${auto.count} del catálogo`}</dd>
            </div>
          </dl>
          {reason && (
            <p role="status" className="border-t pt-3 text-sm">
              <strong>{status === "error" ? "Error" : "Degradado"}:</strong> {reason}
            </p>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
