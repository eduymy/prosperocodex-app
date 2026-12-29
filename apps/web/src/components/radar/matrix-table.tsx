import { StatusBadge } from "@/components/status-badge";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/format";
import { staleWarning } from "@/lib/radar";
import type { MatrixData } from "@/lib/radar-matrix";
import { textLinkClass } from "./radar-row";

/** Table equivalent of the visual matrix (SPEC012 / RF10): same rows, with the source of each one. */
export function MatrixTable({ data, staleAfterDays }: { data: MatrixData; staleAfterDays: number }) {
  return (
    <Table regionLabel="Matriz de firmware en formato tabla">
      <TableCaption className="sr-only">
        Herramientas verificadas para el firmware {data.fwLabel}: estado, rango de firmware, fecha de
        verificación y fuente.
      </TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead scope="col">Herramienta</TableHead>
          <TableHead scope="col">Estado</TableHead>
          <TableHead scope="col">Firmware</TableHead>
          <TableHead scope="col">Verificado</TableHead>
          <TableHead scope="col">Fuente</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {data.rows.map((r) => (
          <TableRow key={r.id}>
            <TableCell className="font-medium">{r.name}</TableCell>
            <TableCell>
              <StatusBadge kind="matrix" status={r.state} />
            </TableCell>
            <TableCell className="font-mono">
              {r.rangeLabel}
              {!r.coversFw && <span className="block font-sans text-xs text-muted-foreground">No cubre {data.fwLabel}</span>}
            </TableCell>
            <TableCell>
              <time dateTime={r.verifiedAt}>{formatDate(r.verifiedAt)}</time>
              {r.stale && (
                <span className="mt-1 block">
                  <StatusBadge kind="validity" status="warning" label="Desfasada" />
                  <span className="sr-only"> {staleWarning(staleAfterDays)}</span>
                </span>
              )}
            </TableCell>
            <TableCell>
              <a href={r.sourceUrl} className={textLinkClass}>
                Fuente<span className="sr-only"> de {r.name}</span>
              </a>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
