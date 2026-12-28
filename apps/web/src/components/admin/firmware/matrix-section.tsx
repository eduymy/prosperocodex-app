import Link from "next/link";
import { deleteFirmwareEntry, reverifyFirmwareEntry } from "@/app/admin/actions/firmware";
import type { Entry } from "@/components/admin/firmware/types";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { SubmitButton } from "@/components/ui/submit-button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatRange, isStale } from "@/lib/admin/firmware";
import { formatDate } from "@/lib/admin/format";
import { KIND_LABELS } from "@/lib/radar";

/** SPEC011 / RF7 — Verified entries of the compatibility matrix. */
export function MatrixSection({ entries, today, staleDays }: { entries: Entry[]; today: string; staleDays: number }) {
  return (
    <section aria-labelledby="matriz" className="flex flex-col gap-3">
      <h2 id="matriz" className="text-lg font-semibold">Matriz de compatibilidad ({entries.length})</h2>
      <p className="text-sm text-muted-foreground">Una verificación se considera desfasada pasados {staleDays} días.</p>
      <Table regionLabel="Tabla de la matriz de compatibilidad">
        <TableHeader>
          <TableRow>
            <TableHead>Nombre</TableHead>
            <TableHead>Tipo</TableHead>
            <TableHead>Firmware</TableHead>
            <TableHead>Estado</TableHead>
            <TableHead>Fuente</TableHead>
            <TableHead>Verificada</TableHead>
            <TableHead>Acciones</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {entries.map((e) => (
            <TableRow key={e.id} className="align-top">
              <TableCell className="font-medium whitespace-normal">
                {e.name}
                <br />
                <span className="font-mono text-xs font-normal text-muted-foreground">{e.id}</span>
              </TableCell>
              <TableCell>{KIND_LABELS[e.kind]}</TableCell>
              <TableCell>{formatRange(e.firmware_min, e.firmware_max)}</TableCell>
              <TableCell><StatusBadge kind="matrix" status={e.state} /></TableCell>
              <TableCell>
                <a href={e.source_url} rel="noopener noreferrer" className="underline underline-offset-2">fuente<span className="sr-only"> de {e.name}</span></a>
              </TableCell>
              <TableCell>
                {formatDate(e.verified_at)}
                {isStale(e.verified_at, today, staleDays) && (
                  <StatusBadge kind="validity" status="warning" label="Desfasada" className="ml-1" />
                )}
              </TableCell>
              <TableCell>
                <div className="flex flex-wrap gap-2">
                  <Button asChild size="sm" variant="outline">
                    <Link href={`/admin/firmware?editar=${encodeURIComponent(e.id)}#editar`}>
                      Editar<span className="sr-only"> {e.name}</span>
                    </Link>
                  </Button>
                  <form action={reverifyFirmwareEntry}>
                    <input type="hidden" name="id" value={e.id} />
                    <SubmitButton size="sm" variant="outline" pendingText="Reverificando…">
                      Reverificar hoy<span className="sr-only"> {e.name}</span>
                    </SubmitButton>
                  </form>
                  <form action={deleteFirmwareEntry}>
                    <input type="hidden" name="id" value={e.id} />
                    <ConfirmDialog
                      size="sm"
                      itemLabel={`la entrada ${e.name} (${formatRange(e.firmware_min, e.firmware_max)}) y sus descartes de señales`}
                      confirmText="Borrar entrada"
                    >
                      Borrar<span className="sr-only"> {e.name}</span>
                    </ConfirmDialog>
                  </form>
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </section>
  );
}
