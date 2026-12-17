import { AlertTriangle, CheckCircle2, CircleDashed, type LucideIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { SiteHeader } from "@/components/site-header";
import { TONE_CLASSES } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime } from "@/lib/format";
import { getHealth } from "@/lib/get-health";
import type { StatusTone } from "@/lib/status";

export const metadata: Metadata = { title: "Estado · Prospero Codex" };

const RUN_STATUS: Record<string, { label: string; tone: StatusTone; icon: LucideIcon }> = {
  success: { label: "Correcto", tone: "success", icon: CheckCircle2 },
  running: { label: "En curso", tone: "neutral", icon: CircleDashed },
  error: { label: "Con error", tone: "danger", icon: AlertTriangle },
};

function StateBadge({ label, tone, icon: Icon }: { label: string; tone: StatusTone; icon: LucideIcon }) {
  return (
    <Badge className={TONE_CLASSES[tone]}>
      <Icon aria-hidden />
      {label}
    </Badge>
  );
}

async function HealthStatus() {
  const { db, lastRun } = await getHealth();
  const run = lastRun ? (RUN_STATUS[lastRun.status] ?? { label: lastRun.status, tone: "neutral" as const, icon: CircleDashed }) : null;
  return (
    <Table regionLabel="Estado de los componentes">
      <TableHeader>
        <TableRow>
          <TableHead>Componente</TableHead>
          <TableHead>Estado</TableHead>
          <TableHead>Detalle</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow>
          <TableCell className="font-medium">Base de datos</TableCell>
          <TableCell>
            {db === "ok" ? (
              <StateBadge label="Operativa" tone="success" icon={CheckCircle2} />
            ) : (
              <StateBadge label="Con error" tone="danger" icon={AlertTriangle} />
            )}
          </TableCell>
          <TableCell className="text-muted-foreground">{db === "ok" ? "Responde a las consultas." : "No responde."}</TableCell>
        </TableRow>
        <TableRow>
          <TableCell className="font-medium">Última ingesta</TableCell>
          <TableCell>{run ? <StateBadge {...run} /> : <StateBadge label="Sin datos" tone="neutral" icon={CircleDashed} />}</TableCell>
          <TableCell className="text-muted-foreground">
            {lastRun ? (
              <>
                <span className="font-mono">{lastRun.job}</span> · {lastRun.finished_at ? <>terminó el <time dateTime={lastRun.finished_at}>{formatDateTime(lastRun.finished_at)}</time></> : "en curso"}
              </>
            ) : (
              "Ninguna todavía."
            )}
          </TableCell>
        </TableRow>
      </TableBody>
    </Table>
  );
}

/** SPEC003 / RF5 — System status (moved from the home page). */
export default function StatusPage() {
  return (
    <>
      <SiteHeader current="/estado" />
      <main id="contenido" tabIndex={-1} className="focus:outline-nonemx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-8 sm:px-8">
        <h1 className="text-2xl font-semibold">Estado del sistema</h1>
        <Card>
          <CardHeader>
            <CardTitle>Componentes</CardTitle>
            <CardDescription>Comprobado en cada visita. Las horas son de Madrid.</CardDescription>
          </CardHeader>
          <CardContent>
            <Suspense fallback={<p className="text-sm text-muted-foreground">Comprobando…</p>}>
              <HealthStatus />
            </Suspense>
          </CardContent>
        </Card>
        <Link href="/" className="text-sm underline underline-offset-4">
          ← Volver al Pulso de la Scene
        </Link>
      </main>
    </>
  );
}
