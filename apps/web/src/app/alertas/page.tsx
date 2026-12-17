import type { Metadata } from "next";
import { io } from "next/cache";
import { AlertTriangle } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { AlertGrid } from "@/components/alerts/alert-grid";
import { AlertsStatus } from "@/components/alerts/alerts-status";
import { TypeFilter } from "@/components/alerts/type-filter";
import { SiteHeader } from "@/components/site-header";
import { buildAlerts, parseAlertType, presentTypes } from "@/lib/alerts";
import { getAlertsData } from "@/lib/get-alerts";

export const metadata: Metadata = { title: "Alertas · Prospero Codex" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

async function AlertList({ searchParams }: Props) {
  const parsed = parseAlertType((await searchParams).tipo);
  const type = parsed === "invalid" ? null : parsed; // unknown type → every alert, with a notice
  const data = await getAlertsData();
  await io();
  const now = new Date();

  if (!data.ok) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        No se han podido cargar las alertas ahora mismo. Inténtalo de nuevo en unos minutos.
      </p>
    );
  }

  const all = buildAlerts(data.rows);
  const alerts = type ? all.filter((a) => a.type === type) : all;
  return (
    <div className="flex flex-col gap-4">
      {parsed === "invalid" && (
        <p role="status" className="flex w-fit items-center gap-2 rounded-lg bg-warning px-3 py-2 text-sm text-warning-foreground">
          <AlertTriangle aria-hidden className="size-4 shrink-0" />
          Ese tipo de alerta no existe: se muestran todas.
        </p>
      )}
      {all.length > 0 && <TypeFilter types={presentTypes(all)} active={type} />}
      <AlertsStatus count={all.length} ttlDays={data.ttlDays} lastBuildAt={data.lastBuildAt} now={now} />
      {alerts.length > 0 ? (
        <AlertGrid alerts={alerts} now={now} />
      ) : (
        all.length > 0 && <p className="text-sm text-muted-foreground">No hay alertas de este tipo.</p>
      )}
    </div>
  );
}

/** SPEC005 / RF12 — Every active alert, filterable by `?tipo=` without JS. */
export default function AlertsPage({ searchParams }: PageProps<"/alertas">) {
  return (
    <>
      <SiteHeader current="/alertas" />
      <main id="contenido" tabIndex={-1} className="mx-auto focus:outline-none flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-8 sm:px-8">
        <p className="text-sm">
          <Link href="/" className="rounded-sm underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring">
            ← Pulso de la Scene
          </Link>
        </p>
        <header>
          <h1 className="text-3xl font-semibold">Alertas de la scene</h1>
          <p className="text-muted-foreground">
            Novedades de los últimos días ordenadas por importancia y antigüedad. Cada alerta enlaza a su fuente.
          </p>
        </header>
        <Suspense fallback={<p className="text-sm text-muted-foreground">Cargando alertas…</p>}>
          <AlertList searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}
