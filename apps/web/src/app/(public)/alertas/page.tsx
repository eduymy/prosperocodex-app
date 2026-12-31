import type { Metadata } from "next";
import { io } from "next/cache";
import { AlertTriangle } from "lucide-react";
import { Suspense } from "react";
import { AlertsBoard } from "@/components/alerts/alerts-board";
import { AlertsStatus } from "@/components/alerts/alerts-status";
import { TodayLink } from "@/components/alerts/today-link";
import { TypeFilter } from "@/components/alerts/type-filter";
import { SiteHeader } from "@/components/site-header";
import { buildAlerts, parseAlertType } from "@/lib/alerts";
import { buildAlertsView } from "@/lib/alerts-groups";
import { getAlertsData } from "@/lib/get-alerts";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Alertas · Prospero Codex" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const intro = (days: string) => `Novedades de los últimos ${days}. Cada alerta enlaza a su fuente.`;

/** The number of days is how long an alert lasts, a panel setting. */
async function Intro() {
  const data = await getAlertsData();
  return <p className="text-muted-foreground">{intro(data.ok ? `${data.ttlDays} días` : "días")}</p>;
}

const TODAY_LINE =
  "flex w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-field-tint px-5 py-2.5 text-[0.9375rem] sm:w-fit sm:rounded-full";

async function AlertList({ searchParams }: Props) {
  const { tipo } = await searchParams;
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

  const parsed = parseAlertType(tipo, data.types);
  const type = parsed === "invalid" ? null : parsed; // unknown or disabled type → every alert, with a notice
  const view = buildAlertsView(buildAlerts(data.rows), type, now, data.types);
  const today = view.today && (
    <>
      <span aria-hidden className="size-2.5 shrink-0 rounded-full bg-action ring-4 ring-action/20" />
      <strong>{view.today.headline}</strong>
      <span>{view.today.breakdown}</span>
    </>
  );
  return (
    <div className="flex flex-col gap-5">
      {parsed === "invalid" && (
        <p role="status" className="flex w-fit items-center gap-2 rounded-lg bg-warning px-3 py-2 text-sm text-warning-foreground">
          <AlertTriangle aria-hidden className="size-4 shrink-0" />
          Ese tipo de alerta no existe: se muestran todas.
        </p>
      )}
      {today &&
        (view.todayListed ? (
          <TodayLink
            filtered={type !== null}
            className={cn(TODAY_LINE, "border border-field-line outline-none hover:underline hover:underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring")}
          >
            {today}
          </TodayLink>
        ) : (
          <p className={TODAY_LINE}>{today}</p>
        ))}
      {view.total > 0 && <TypeFilter types={view.typeCounts} total={view.total} active={type} />}
      <AlertsStatus count={view.total} ttlDays={data.ttlDays} lastBuildAt={data.lastBuildAt} now={now} />
      {view.aiSummaries && (
        <p className="-mt-3 text-xs text-muted-foreground">
          Las descripciones en español se escriben de forma automática y pueden tener errores. La fuente está en cada alerta.
        </p>
      )}
      {view.shown > 0 ? (
        // The key replays the entrance and closes the groups when the filter changes. Only here: the pressed filter keeps the focus.
        <AlertsBoard key={type ?? "all"} view={view} now={now} />
      ) : (
        view.total > 0 && <p className="text-sm text-muted-foreground">No hay alertas de este tipo.</p>
      )}
    </div>
  );
}

/** SPEC005 / RF12, SPEC026 — Every active alert, grouped and by day, filterable by `?tipo=` without JS. */
export default function AlertsPage({ searchParams }: PageProps<"/alertas">) {
  return (
    <>
      <SiteHeader current="/alertas" />
      <main id="contenido" tabIndex={-1} className="mx-auto focus:outline-none flex w-full max-w-5xl flex-1 flex-col gap-5 px-4 py-5 sm:px-8 sm:py-8">
        <header>
          <h1 className="font-display text-2xl font-bold sm:text-3xl">Alertas de la scene</h1>
          <Suspense fallback={<p className="text-muted-foreground">{intro("días")}</p>}>
            <Intro />
          </Suspense>
        </header>
        {/* The list streams in and needs a script to appear (SPEC026 / D10). */}
        <noscript>
          <style>{".alerts-loading{display:none}"}</style>
          <p className="text-sm text-muted-foreground">Para ver las alertas hay que activar JavaScript.</p>
        </noscript>
        <Suspense fallback={<p className="alerts-loading text-sm text-muted-foreground">Cargando alertas…</p>}>
          <AlertList searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}
