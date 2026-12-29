import Link from "next/link";
import type { ReactNode } from "react";
import { ignoreCandidates } from "@/app/admin/actions/repos";
import { BulkIgnoreBar } from "@/components/admin/bulk-ignore-bar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime, pageOf } from "@/lib/admin/format";
import { getAdminSupabase } from "@/lib/admin/supabase";
import { selectorOptions } from "@/lib/categories";
import { parseCategoryMatch, type CategoryMatch } from "@/lib/category-suggestion";
import { getCategories } from "@/lib/get-categories";
import { cn } from "@/lib/utils";

export type CandidateState = "pending" | "approved" | "ignored";
/** `searchParams` of the page, already resolved. */
export type ListParams = Record<string, string | string[] | undefined>;
/** What the actions column of a row gets besides the candidate. */
export type RowContext = { here: string; match: CategoryMatch | null; categoryOptions: ReturnType<typeof selectorOptions> };

export type Candidate = {
  id: string;
  full_name: string;
  description: string | null;
  html_url: string | null;
  stars: number | null;
  pushed_at: string | null;
  topics: string[];
  matched_by: string[];
  sensitive: boolean;
  state: CandidateState;
  ignored_reason: string | null;
};

const BULK_FORM = "bulk-ignore";
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** SPEC006 / RF13 — A page of candidates in one state, with search and pagination. Each tab gives its actions. */
export async function CandidateList({
  state,
  params,
  renderActions,
}: {
  state: CandidateState;
  params: ListParams;
  renderActions: (c: Candidate, ctx: RowContext) => ReactNode;
}) {
  const q = (first(params.q) ?? "").trim().slice(0, 100);
  const { page: asked } = pageOf(params.pagina);

  const cats = await getCategories();
  if (!cats.ok) return <p role="alert">No se han podido cargar las categorías.</p>;
  const categoryOptions = selectorOptions(cats.categories);

  const supabase = await getAdminSupabase();
  const load = (page: number) => {
    const { from, to } = pageOf(String(page));
    const query = supabase
      .from("github_candidates")
      .select("id, full_name, description, html_url, stars, pushed_at, topics, matched_by, sensitive, state, ignored_reason", { count: "exact" })
      .eq("state", state)
      .order("sensitive", { ascending: false })
      .order("stars", { ascending: false, nullsFirst: false })
      .order("full_name")
      .range(from, to);
    return q ? query.ilike("full_name", `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`) : query;
  };
  const result = await load(asked);
  // Past the last page PostgREST answers with an error (PGRST103) or with nothing (SPEC021 / RF3).
  const outOfRange = asked > 1 && (result.error?.code === "PGRST103" || (!result.error && result.data?.length === 0));
  const { data, count, error } = outOfRange ? await load(1) : result;
  const page = outOfRange ? 1 : asked;
  if (error) return <p role="alert">No se han podido cargar los candidatos.</p>;
  const rows = (data ?? []) as Candidate[];
  const total = count ?? 0;
  const bulk = state === "pending";
  // One `category_match` call per row of the page (max 50, in parallel): only where approving is possible.
  const matches = new Map<string, CategoryMatch | null>();
  if (state !== "approved") {
    await Promise.all(
      rows.map(async (c) => {
        const { data: m } = await supabase.rpc("category_match", { full_name: c.full_name, description: c.description ?? "", topics: c.topics });
        matches.set(c.id, parseCategoryMatch(m));
      }),
    );
  }
  const listLink = (p: number) => `/admin/repos?estado=${state}${q ? `&q=${encodeURIComponent(q)}` : ""}&pagina=${p}`;
  const here = listLink(page);

  return (
    <div className="flex flex-col gap-4">
      <form className="flex flex-wrap items-end gap-2" action="/admin/repos">
        <input type="hidden" name="estado" value={state} />
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="q">Buscar por nombre</Label>
          <Input id="q" name="q" defaultValue={q} />
        </div>
        <Button type="submit" variant="outline" className="h-10 rounded-full px-4">
          Buscar
        </Button>
      </form>
      {outOfRange && (
        <p role="status" className="text-sm">
          La página {asked} no existe: se muestra la primera.
        </p>
      )}
      <p className="text-sm text-muted-foreground">
        {total === 1 ? "1 candidato" : `${total} candidatos`}.{" "}
        {state === "approved"
          ? "Ignorar un aprobado lo pasa a Ignorados y deja de seguir su repo."
          : "Los sensibles van primero: antes de aprobarlos, comprueba que no enlazan juegos ni PKGs."}
      </p>

      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No hay candidatos en esta vista.</p>
      ) : (
        <>
          <Table className="max-xl:block">
            <TableHeader className="max-xl:sr-only">
              <TableRow>
                {bulk && (
                  <TableHead className="w-10">
                    <span className="sr-only">Seleccionar</span>
                  </TableHead>
                )}
                <TableHead>Repositorio</TableHead>
                <TableHead className="xl:w-36">Actividad</TableHead>
                <TableHead className="xl:w-72">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="max-xl:block">
              {rows.map((c) => (
                <TableRow
                  key={c.id}
                  className={cn(
                    "max-xl:grid max-xl:grid-cols-[auto_minmax(0,1fr)] max-xl:gap-x-2 max-xl:py-2",
                    // SPEC021 / D3: compact pending rows on phones (activity and "Revisar" share a line).
                    bulk && "max-md:grid-cols-[auto_minmax(0,1fr)_auto] max-md:py-1.5",
                  )}
                >
                  {bulk && (
                    <TableCell className="align-top max-md:py-0">
                      {/* Belongs to the bulk form through `form=`: forms never nest. */}
                      <input
                        type="checkbox"
                        name="id"
                        value={c.id}
                        form={BULK_FORM}
                        aria-label={`Seleccionar ${c.full_name}`}
                        className="size-6 accent-action focus-visible:outline-2 focus-visible:outline-offset-2"
                      />
                    </TableCell>
                  )}
                  <TableCell className={cn("align-top whitespace-normal break-words max-xl:col-start-2", bulk && "max-md:col-end-4 max-md:py-0")}>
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
                    {c.description && <p className={cn("mt-1 text-sm", bulk && "max-md:line-clamp-2")}>{c.description}</p>}
                    <p className={cn("mt-1 text-xs text-muted-foreground", bulk && "max-md:hidden")}>
                      Encontrado por: {c.matched_by.join(", ") || "—"}
                      {c.topics.length > 0 && ` · topics: ${c.topics.join(", ")}`}
                    </p>
                    {c.ignored_reason && <p className="mt-1 text-xs">Motivo: {c.ignored_reason}</p>}
                  </TableCell>
                  <TableCell
                    className={cn(
                      "align-top whitespace-normal text-xs text-muted-foreground max-xl:col-start-2 max-xl:py-0",
                      bulk && "max-md:row-start-2 max-md:self-center",
                    )}
                  >
                    ★ {c.stars ?? "—"}
                    <br className={bulk ? "max-md:hidden" : undefined} />
                    {bulk && <span className="md:hidden"> · </span>}
                    Último push {formatDateTime(c.pushed_at)}
                  </TableCell>
                  <TableCell className={cn("align-top whitespace-normal max-xl:col-span-full", bulk && "max-md:col-start-3 max-md:row-start-2 max-md:py-0")}>
                    {renderActions(c, { here, match: matches.get(c.id) ?? null, categoryOptions })}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {bulk && (
            <BulkIgnoreBar formId={BULK_FORM} action={ignoreCandidates} returnTo={here} rowCount={rows.length}>
              <div className="flex flex-col gap-1">
                <Label htmlFor={`${BULK_FORM}-reason`} className="text-xs">
                  Motivo (obligatorio)
                </Label>
                <Input id={`${BULK_FORM}-reason`} name="reason" maxLength={300} required placeholder="Fuera de alcance, enlaza PKGs…" className="h-7 text-sm" />
              </div>
            </BulkIgnoreBar>
          )}
        </>
      )}

      {total > 50 && (
        <nav aria-label="Páginas" className="flex items-center gap-3 text-sm">
          {page > 1 && <Link href={listLink(page - 1)} className="py-0.5 underline">← Anterior</Link>}
          <span>
            Página {page} de {Math.ceil(total / 50)}
          </span>
          {page * 50 < total && <Link href={listLink(page + 1)} className="py-0.5 underline">Siguiente →</Link>}
        </nav>
      )}
    </div>
  );
}
