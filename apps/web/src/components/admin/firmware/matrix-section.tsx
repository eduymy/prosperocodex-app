import { randomUUID } from "node:crypto";
import Link from "next/link";
import { Fragment } from "react";
import { deleteFirmwareEntry, reverifyFirmwareEntry } from "@/app/admin/actions/firmware";
import { EntryEdit } from "@/components/admin/firmware/entry-edit";
import type { Entry } from "@/components/admin/firmware/types";
import { RowForm, RowList, RowNote } from "@/components/admin/row-actions";
import { StatusBadge } from "@/components/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { SubmitButton } from "@/components/ui/submit-button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatRange, isStale } from "@/lib/admin/firmware";
import { pendingSignalsText, type SignalRef } from "@/lib/admin/firmware-queue";
import { formatDate } from "@/lib/admin/format";
import { reviewHref, signalKey } from "@/lib/admin/review";
import { categoryLabel, categoryMap, type RepoCategory } from "@/lib/categories";
import { cn } from "@/lib/utils";

// SPEC021 / RF6: below `xl` each row is a card, with the same HTML. Changing `display` drops the table semantics
// in some browsers, hence the explicit roles.
const CELL = "max-xl:block max-xl:py-1 max-xl:whitespace-normal max-xl:wrap-anywhere";

/** Visible name of a value in a card; screen readers already get it from the column header. */
const CardLabel = ({ children }: { children: string }) => (
  <span aria-hidden="true" className="text-muted-foreground xl:hidden">{children}: </span>
);

type Props = {
  entries: Entry[];
  signals: SignalRef[];
  categories: RepoCategory[];
  today: string;
  staleDays: number;
};

/** SPEC011 / RF7 — Verified entries of the compatibility matrix. */
export function MatrixSection({ entries, signals, categories, today, staleDays }: Props) {
  const byKind = categoryMap(categories);
  // SPEC031 / RF1: tells the window of a row that the matrix has been drawn again.
  const stamp = randomUUID();
  return (
    <section aria-labelledby="matriz" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="matriz" className="text-lg font-semibold">Matriz de compatibilidad ({entries.length})</h2>
        <EntryEdit id="" name="" creates stamp={stamp} href="/admin/firmware?nuevo=#editar" className={cn(buttonVariants({ size: "sm" }))}>
          Nueva entrada
        </EntryEdit>
      </div>
      <p className="text-sm text-muted-foreground">Una verificación se considera desfasada pasados {staleDays} días.</p>
      <RowList stamp={stamp} headingId="matriz">
      <Table role="table" regionLabel="Tabla de la matriz de compatibilidad" className="max-xl:block">
        <TableHeader role="rowgroup" className="max-xl:sr-only">
          <TableRow role="row">
            {["Nombre", "Tipo", "Firmware", "Estado", "Fuente", "Verificada", "Acciones"].map((h) => (
              <TableHead key={h} role="columnheader">{h}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody role="rowgroup" className="max-xl:flex max-xl:flex-col max-xl:gap-3">
          {entries.map((e) => {
            // Newest first: the one that has to be reviewed first.
            const pending = signals.filter((s) => s.entry_id === e.id);
            return (
              <Fragment key={e.id}>
                <RowNote row={e.id} at="start" columns={7} />
                <TableRow data-row={e.id} role="row" className="align-top max-xl:grid max-xl:rounded-lg max-xl:border! max-xl:p-2 sm:max-xl:grid-cols-2">
                  {/* A long name without spaces breaks at any width: it must not push the buttons out. */}
                  <TableCell role="cell" className={`${CELL} min-w-40 font-medium whitespace-normal wrap-anywhere sm:max-xl:col-span-2`}>
                    {e.name}
                    <br />
                    <span className="font-mono text-xs font-normal text-muted-foreground">{e.id}</span>
                  </TableCell>
                  <TableCell role="cell" className={CELL}><CardLabel>Tipo</CardLabel>{categoryLabel(byKind, e.kind)}</TableCell>
                  <TableCell role="cell" className={CELL}><CardLabel>Firmware</CardLabel>{formatRange(e.firmware_min, e.firmware_max)}</TableCell>
                  <TableCell role="cell" className={CELL}><CardLabel>Estado</CardLabel><StatusBadge kind="matrix" status={e.state} /></TableCell>
                  <TableCell role="cell" className={CELL}>
                    <CardLabel>Fuente</CardLabel>
                    <a href={e.source_url} rel="noopener noreferrer" className="inline-block min-h-6 underline underline-offset-2">
                      fuente<span className="sr-only"> de {e.name}</span>
                    </a>
                  </TableCell>
                  <TableCell role="cell" className={`${CELL} sm:max-xl:col-span-2`}>
                    <CardLabel>Verificada</CardLabel>
                    {formatDate(e.verified_at)}
                    {isStale(e.verified_at, today, staleDays) && (
                      <StatusBadge kind="validity" status="warning" label="Desfasada" className="ml-1" />
                    )}
                  </TableCell>
                  <TableCell role="cell" className={`${CELL} sm:max-xl:col-span-2`}>
                    <div className="flex flex-wrap items-center gap-2 xl:min-w-44 min-[81rem]:min-w-61">
                      <EntryEdit
                        id={e.id}
                        name={e.name}
                        stamp={stamp}
                        href={`/admin/firmware?editar=${encodeURIComponent(e.id)}#editar`}
                        // `cn`, as in `Button`: without it the transparent border of the base wins.
                        className={cn(buttonVariants({ size: "sm", variant: "outline" }))}
                      >
                        Editar<span className="sr-only"> {e.name}</span>
                      </EntryEdit>
                      {/* SPEC021 / D1: reverifying would hide the pending signals. */}
                      {pending.length === 0 && (
                        <RowForm action={reverifyFirmwareEntry} name="reverifyFirmwareEntry" row={e.id} label={e.name}>
                          <input type="hidden" name="id" value={e.id} />
                          <SubmitButton size="sm" variant="outline" pendingText="Reverificando…">
                            Reverificar hoy<span className="sr-only"> {e.name}</span>
                          </SubmitButton>
                        </RowForm>
                      )}
                      <RowForm action={deleteFirmwareEntry} name="deleteFirmwareEntry" row={e.id} label={e.name}>
                        <input type="hidden" name="id" value={e.id} />
                        <ConfirmDialog
                          size="sm"
                          itemLabel={`la entrada ${e.name} (${formatRange(e.firmware_min, e.firmware_max)}) y sus descartes de señales`}
                          confirmText="Borrar entrada"
                        >
                          Borrar<span className="sr-only"> {e.name}</span>
                        </ConfirmDialog>
                      </RowForm>
                    </div>
                    {pending.length > 0 && (
                      <p className="mt-2 text-sm whitespace-normal">
                        {pendingSignalsText(pending.length)}.{" "}
                        <Link
                          href={reviewHref("senales", { pos: 0, item: signalKey(e.id, pending[0].source_url) })}
                          className="inline-block min-h-6 rounded-sm underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          Revisar la señal<span className="sr-only"> de {e.name}</span>
                        </Link>
                      </p>
                    )}
                  </TableCell>
                </TableRow>
                <RowNote row={e.id} at="end" columns={7} />
              </Fragment>
            );
          })}
        </TableBody>
      </Table>
      </RowList>
    </section>
  );
}
