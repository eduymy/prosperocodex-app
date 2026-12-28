import Link from "next/link";
import { Suspense } from "react";
import { approveCandidate, ignoreCandidates, unapproveCandidate } from "../../actions";
import { Flash } from "@/components/admin/flash";
import { AdminGate } from "@/components/admin/gate";
import { BulkIgnoreBar } from "@/components/admin/bulk-ignore-bar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { SubmitButton } from "@/components/ui/submit-button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime, pageOf } from "@/lib/admin/format";
import { getAdminSupabase } from "@/lib/admin/supabase";
import { selectorOptions } from "@/lib/categories";
import { parseCategoryMatch, preselectedSlug, suggestionText, type CategoryMatch } from "@/lib/category-suggestion";
import { getCategories } from "@/lib/get-categories";

const STATES = { pending: "Pendientes", approved: "Aprobados", ignored: "Ignorados" } as const;
type State = keyof typeof STATES;
type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

type Candidate = {
  id: string;
  full_name: string;
  description: string | null;
  html_url: string | null;
  stars: number | null;
  pushed_at: string | null;
  topics: string[];
  matched_by: string[];
  sensitive: boolean;
  state: State;
  ignored_reason: string | null;
};

const BULK_FORM = "bulk-ignore";
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

async function Candidates({ searchParams }: Props) {
  const params = await searchParams;
  const stateParam = first(params.estado);
  const state: State = stateParam && stateParam in STATES ? (stateParam as State) : "pending";
  const q = (first(params.q) ?? "").trim().slice(0, 100);
  const { page, from, to } = pageOf(params.pagina);

  const cats = await getCategories();
  if (!cats.ok) return <p role="alert">No se han podido cargar las categorías.</p>;
  const categoryOptions = selectorOptions(cats.categories);

  const supabase = await getAdminSupabase();
  let query = supabase
    .from("github_candidates")
    .select("id, full_name, description, html_url, stars, pushed_at, topics, matched_by, sensitive, state, ignored_reason", { count: "exact" })
    .eq("state", state)
    .order("sensitive", { ascending: false })
    .order("stars", { ascending: false, nullsFirst: false })
    .order("full_name")
    .range(from, to);
  if (q) query = query.ilike("full_name", `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`);
  const { data, count, error } = await query;
  if (error) return <p role="alert">No se han podido cargar los candidatos.</p>;
  const rows = (data ?? []) as Candidate[];
  const total = count ?? 0;
  const bulk = state === "pending";
  // One `category_match` call per row of the page (max 50, in parallel): only where approving is possible.
  const offered = categoryOptions.map((o) => o.slug);
  const matches = new Map<string, CategoryMatch | null>();
  if (state !== "approved") {
    await Promise.all(
      rows.map(async (c) => {
        const { data: m } = await supabase.rpc("category_match", { full_name: c.full_name, description: c.description ?? "", topics: c.topics });
        matches.set(c.id, parseCategoryMatch(m));
      }),
    );
  }
  const here = `/admin/candidatos?estado=${state}${q ? `&q=${encodeURIComponent(q)}` : ""}&pagina=${page}`;
  const pageLink = (p: number) => `/admin/candidatos?estado=${state}${q ? `&q=${encodeURIComponent(q)}` : ""}&pagina=${p}`;

  return (
    <div className="flex flex-col gap-4">
      <nav aria-label="Filtrar por estado">
        <ul className="flex flex-wrap gap-2">
          {(Object.keys(STATES) as State[]).map((s) => (
            <li key={s}>
              <Button asChild variant={s === state ? "default" : "outline"} size="sm">
                <Link href={`/admin/candidatos?estado=${s}`} aria-current={s === state ? "page" : undefined}>
                  {STATES[s]}
                </Link>
              </Button>
            </li>
          ))}
        </ul>
      </nav>
      <form className="flex flex-wrap items-end gap-2" action="/admin/candidatos">
        <input type="hidden" name="estado" value={state} />
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="q">Buscar por nombre</Label>
          <Input id="q" name="q" defaultValue={q} />
        </div>
        <Button type="submit" variant="outline">
          Buscar
        </Button>
      </form>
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
              {rows.map((c) => {
                const match = matches.get(c.id) ?? null;
                const suggestion = suggestionText(match);
                return (
                <TableRow key={c.id} className="max-xl:grid max-xl:grid-cols-[auto_minmax(0,1fr)] max-xl:gap-x-2 max-xl:py-2">
                  {bulk && (
                    <TableCell className="align-top">
                      {/* Belongs to the bulk form through `form=`: forms never nest. */}
                      <input
                        type="checkbox"
                        name="id"
                        value={c.id}
                        form={BULK_FORM}
                        aria-label={`Seleccionar ${c.full_name}`}
                        className="size-6 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2"
                      />
                    </TableCell>
                  )}
                  <TableCell className="align-top whitespace-normal break-words max-xl:col-start-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={c.html_url ?? `https://github.com/${c.full_name}`}
                        rel="noopener noreferrer"
                        className="font-medium underline-offset-4 hover:underline"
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
                  <TableCell className="align-top whitespace-normal text-xs text-muted-foreground max-xl:col-start-2 max-xl:py-0">
                    ★ {c.stars ?? "—"}
                    <br />
                    Último push {formatDateTime(c.pushed_at)}
                  </TableCell>
                  {state === "approved" && (
                    <TableCell className="align-top whitespace-normal max-xl:col-span-full">
                      <form action={unapproveCandidate} className="flex items-end gap-2">
                        <input type="hidden" name="id" value={c.id} />
                        <input type="hidden" name="return_to" value={here} />
                        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                          <Label htmlFor={`reason-${c.id}`} className="text-xs">
                            Motivo para ignorar
                          </Label>
                          <Input
                            id={`reason-${c.id}`}
                            aria-label={`Motivo para ignorar ${c.full_name}`}
                            aria-describedby={`unapprove-hint-${c.id}`}
                            name="reason"
                            maxLength={300}
                            required
                            className="h-7 text-sm"
                          />
                        </div>
                        <SubmitButton size="sm" variant="outline" pendingText="Ignorando…" aria-label={`Ignorar ${c.full_name} y retirar su repo`}>
                          Ignorar
                        </SubmitButton>
                      </form>
                      <p id={`unapprove-hint-${c.id}`} className="mt-1.5 text-xs text-muted-foreground">
                        Aprobado por error: deja de seguirlo. Se puede volver a aprobar desde Ignorados.
                      </p>
                    </TableCell>
                  )}
                  {state !== "approved" && (
                    <TableCell className="align-top whitespace-normal max-xl:col-span-full">
                      <div className="flex flex-col gap-3">
                        <form action={approveCandidate} className="flex flex-wrap items-end gap-2">
                          <input type="hidden" name="id" value={c.id} />
                          <input type="hidden" name="return_to" value={here} />
                          <div className="flex flex-col gap-1.5">
                            <Label htmlFor={`cat-${c.id}`} className="text-xs">
                              Categoría
                            </Label>
                            <NativeSelect
                              id={`cat-${c.id}`}
                              aria-label={`Categoría de ${c.full_name}`}
                              aria-describedby={suggestion ? `cat-hint-${c.id}` : undefined}
                              name="category"
                              defaultValue={preselectedSlug(match, offered)}
                              required
                              size="sm"
                            >
                              <NativeSelectOption value="" disabled>
                                Elige…
                              </NativeSelectOption>
                              {categoryOptions.map((cat) => (
                                <NativeSelectOption key={cat.slug} value={cat.slug}>
                                  {cat.label}
                                </NativeSelectOption>
                              ))}
                            </NativeSelect>
                            {suggestion && (
                              <p id={`cat-hint-${c.id}`} className="text-xs text-muted-foreground">
                                {suggestion}
                              </p>
                            )}
                          </div>
                          <SubmitButton size="sm" pendingText="Aprobando…" aria-label={`Aprobar ${c.full_name}`}>
                            Aprobar
                          </SubmitButton>
                        </form>
                        {bulk && (
                          <form action={ignoreCandidates} className="flex items-end gap-2">
                            <input type="hidden" name="id" value={c.id} />
                            <input type="hidden" name="return_to" value={here} />
                            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                              <Label htmlFor={`reason-${c.id}`} className="text-xs">
                                Motivo para ignorar
                              </Label>
                              <Input id={`reason-${c.id}`} aria-label={`Motivo para ignorar ${c.full_name}`} name="reason" maxLength={300} required className="h-7 text-sm" />
                            </div>
                            <SubmitButton size="sm" variant="outline" pendingText="Ignorando…" aria-label={`Ignorar ${c.full_name}`}>
                              Ignorar
                            </SubmitButton>
                          </form>
                        )}
                      </div>
                    </TableCell>
                  )}
                </TableRow>
                );
              })}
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
          {page > 1 && <Link href={pageLink(page - 1)} className="underline">← Anterior</Link>}
          <span>
            Página {page} de {Math.ceil(total / 50)}
          </span>
          {page * 50 < total && <Link href={pageLink(page + 1)} className="underline">Siguiente →</Link>}
        </nav>
      )}
    </div>
  );
}

/** SPEC006 / RF13 — GitHub review queue: approve with a category or ignore with a reason. */
export default function CandidatesPage({ searchParams }: PageProps<"/admin/candidatos">) {
  return (
    <>
      <h1 className="text-2xl font-semibold">Candidatos de GitHub</h1>
      <Suspense fallback={null}>
        <Flash searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Cargando…</p>}>
        <AdminGate>{() => <Candidates searchParams={searchParams} />}</AdminGate>
      </Suspense>
    </>
  );
}
