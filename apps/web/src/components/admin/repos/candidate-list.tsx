import { randomUUID } from "node:crypto";
import type { ReactNode } from "react";
import { RowList, RowNote } from "@/components/admin/row-actions";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime } from "@/lib/admin/format";
import type { selectorOptions } from "@/lib/categories";
import type { CategoryMatch } from "@/lib/category-suggestion";
import { CandidateSearch, loadCandidates, OutOfRange, Pager, type Candidate, type CandidateState, type ListParams } from "./candidate-data";

/** What the actions column of a row gets besides the candidate. */
export type RowContext = { here: string; match: CategoryMatch | null; categoryOptions: ReturnType<typeof selectorOptions> };

/** SPEC006 / RF13 — The approved and ignored candidates, with search and pagination. Each tab gives its actions. */
export async function CandidateList({
  state,
  params,
  renderActions,
}: {
  state: Extract<CandidateState, "approved" | "ignored">;
  params: ListParams;
  renderActions: (c: Candidate, ctx: RowContext) => ReactNode;
}) {
  const list = await loadCandidates(state, params, 50);
  if (!list) return <p role="alert">No se han podido cargar los candidatos.</p>;
  const { rows, total, here, matches, categoryOptions } = list;

  return (
    <div className="flex flex-col gap-4">
      <CandidateSearch state={state} q={list.q} />
      <OutOfRange list={list} />
      <p id="candidatos-lista" className="rounded-sm text-sm text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {total === 1 ? "1 candidato" : `${total} candidatos`}.{" "}
        {state === "approved"
          ? "Ignorar un aprobado lo pasa a Ignorados y deja de seguir su repo."
          : "Los sensibles van primero: antes de aprobarlos, comprueba que no enlazan juegos ni PKGs."}
      </p>

      <RowList stamp={randomUUID()} headingId="candidatos-lista">
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No hay candidatos en esta vista.</p>
      ) : (
        <Table className="max-xl:block">
          <TableHeader className="max-xl:sr-only">
            <TableRow>
              <TableHead>Repositorio</TableHead>
              <TableHead className="xl:w-36">Actividad</TableHead>
              <TableHead className="xl:w-72">Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="max-xl:block">
            {rows.map((c) => (
              <TableRow key={c.id} data-row={c.id} className="max-xl:flex max-xl:flex-col max-xl:py-2">
                <TableCell className="align-top whitespace-normal break-words">
                  <RowNote row={c.id} at="start" />
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={c.html_url ?? `https://github.com/${c.full_name}`}
                      rel="noopener noreferrer"
                      className="py-0.5 font-medium underline-offset-4 hover:underline"
                    >
                      {c.full_name}
                    </a>
                    {c.sensitive && <Badge className="bg-warning text-warning-foreground">⚠ Sensible</Badge>}
                  </div>
                  {c.description && <p className="mt-1 text-sm">{c.description}</p>}
                  <p className="mt-1 text-xs text-muted-foreground">
                    Encontrado por: {c.matched_by.join(", ") || "—"}
                    {c.topics.length > 0 && ` · topics: ${c.topics.join(", ")}`}
                  </p>
                  {c.ignored_reason && <p className="mt-1 text-xs">Motivo: {c.ignored_reason}</p>}
                </TableCell>
                <TableCell className="align-top whitespace-normal text-xs text-muted-foreground max-xl:py-0">
                  ★ {c.stars ?? "—"}
                  <br />
                  Último push {formatDateTime(c.pushed_at)}
                </TableCell>
                <TableCell className="align-top whitespace-normal">
                  {renderActions(c, { here, match: matches.get(c.id) ?? null, categoryOptions })}
                  <RowNote row={c.id} at="end" />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      </RowList>

      <Pager page={list.page} size={list.size} total={total} href={list.listLink} />
    </div>
  );
}
