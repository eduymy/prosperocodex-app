import Link from "next/link";
import { HealthBadge } from "@/components/admin/health-badge";
import { formatDateTime } from "@/lib/admin/format";
import { getHealth } from "@/lib/get-health";
import { HEALTH_STATUS_LABEL, healthStatus, statusReason } from "@/lib/health";

/** SPEC020 / RF2 — The system status in one line; the detail appears only when something is wrong. */
export async function StatusLine() {
  const health = await getHealth();
  const now = new Date();
  const status = healthStatus(health, now);
  const reason = statusReason(health, now);
  const last = health.lastFinished;
  return (
    <div className="flex flex-col gap-2 text-sm">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-medium">Estado del sistema:</span>
        <HealthBadge level={status} label={HEALTH_STATUS_LABEL[status]} />
        <Link href="/admin/actividad" className="rounded-sm underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Ver actividad
        </Link>
      </p>
      {reason && (
        <div className="flex flex-col gap-1 rounded-lg border border-warning-foreground p-3">
          <p>{reason}</p>
          {last && (
            <p className="text-muted-foreground">
              {/* A failed run is already named by the reason above. */}
              {last.status === "success" ? (
                <>
                  Última ingesta terminada: <span className="font-mono">{last.job}</span>, el{" "}
                </>
              ) : (
                "Terminó el "
              )}
              {formatDateTime(last.finished_at ?? last.started_at)} (hora de Madrid).
            </p>
          )}
        </div>
      )}
    </div>
  );
}
