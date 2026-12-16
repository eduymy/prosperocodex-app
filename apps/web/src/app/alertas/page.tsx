import type { Metadata } from "next";
import { io } from "next/cache";
import Link from "next/link";
import { Suspense } from "react";
import { AlertItem } from "@/components/alerts/alert-item";
import { AlertsStatus } from "@/components/alerts/alerts-status";
import { TypeFilter } from "@/components/alerts/type-filter";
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
      <p role="status" className="text-sm text-neutral-600 dark:text-neutral-300">
        No se han podido cargar las alertas ahora mismo. Inténtalo de nuevo en unos minutos.
      </p>
    );
  }

  const all = buildAlerts(data.rows);
  const alerts = type ? all.filter((a) => a.type === type) : all;
  return (
    <div className="flex flex-col gap-4">
      {parsed === "invalid" && (
        <p role="status" className="text-sm text-amber-800 dark:text-amber-300">
          Ese tipo de alerta no existe: se muestran todas.
        </p>
      )}
      {all.length > 0 && <TypeFilter types={presentTypes(all)} active={type} />}
      {alerts.length > 0 ? (
        <ul className="flex flex-col">
          {alerts.map((a) => (
            <AlertItem key={a.url + a.type} alert={a} now={now} />
          ))}
        </ul>
      ) : (
        all.length > 0 && <p className="text-sm text-neutral-600 dark:text-neutral-300">No hay alertas de este tipo.</p>
      )}
      <AlertsStatus count={all.length} ttlDays={data.ttlDays} lastBuildAt={data.lastBuildAt} now={now} />
    </div>
  );
}

/** SPEC005 / RF12 — Every active alert, filterable by `?tipo=` without JS. */
export default function AlertsPage({ searchParams }: PageProps<"/alertas">) {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-8 sm:px-8">
      <nav className="text-sm">
        <Link href="/" className="underline underline-offset-4">
          ← Pulso de la Scene
        </Link>
      </nav>
      <header>
        <h1 className="text-3xl font-semibold">Alertas de la scene</h1>
        <p className="text-neutral-600 dark:text-neutral-300">
          Novedades de los últimos días ordenadas por importancia y antigüedad. Cada alerta enlaza a su fuente.
        </p>
      </header>
      <Suspense fallback={<p className="text-sm text-neutral-500">Cargando alertas…</p>}>
        <AlertList searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
