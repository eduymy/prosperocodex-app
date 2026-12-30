import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { pageOf } from "@/lib/admin/format";
import { getAdminSupabase } from "@/lib/admin/supabase";
import { likePattern } from "@/lib/admin/tracked-repos";
import { selectorOptions } from "@/lib/categories";
import { parseCategoryMatch, type CategoryMatch } from "@/lib/category-suggestion";
import { getCategories } from "@/lib/get-categories";

export type CandidateState = "pending" | "approved" | "ignored" | "held";
/** `searchParams` of the page, already resolved. */
export type ListParams = Record<string, string | string[] | undefined>;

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
  held_reason: string | null;
  catalog_exception: boolean;
};

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/**
 * SPEC006 / RF13 — A page of candidates in one state, with search, pagination and (where approving is
 * possible) the suggested category of each one. `null` when something could not be read.
 */
export async function loadCandidates(state: CandidateState, params: ListParams, size: number) {
  const q = (first(params.q) ?? "").trim().slice(0, 100);
  const { page: asked } = pageOf(params.pagina, size);

  const cats = await getCategories();
  if (!cats.ok) return null;
  const categoryOptions = selectorOptions(cats.categories);

  const supabase = await getAdminSupabase();
  const load = (page: number) => {
    const { from, to } = pageOf(String(page), size);
    const query = supabase
      .from("github_candidates")
      .select("id, full_name, description, html_url, stars, pushed_at, topics, matched_by, sensitive, state, ignored_reason, held_reason, catalog_exception", { count: "exact" })
      .eq("state", state)
      .order("sensitive", { ascending: false })
      .order("stars", { ascending: false, nullsFirst: false })
      .order("full_name")
      .range(from, to);
    return q ? query.ilike("full_name", likePattern(q)) : query;
  };
  const result = await load(asked);
  // Past the last page PostgREST answers with an error (PGRST103) or with nothing (SPEC021 / RF3).
  const outOfRange = asked > 1 && (result.error?.code === "PGRST103" || (!result.error && result.data?.length === 0));
  const { data, count, error } = outOfRange ? await load(1) : result;
  if (error) return null;
  const rows = (data ?? []) as Candidate[];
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
  const page = outOfRange ? 1 : asked;
  const listLink = (p: number) => `/admin/repos?estado=${state}${q ? `&q=${encodeURIComponent(q)}` : ""}&pagina=${p}`;
  return { rows, total: count ?? 0, page, asked, outOfRange, q, size, matches, categoryOptions, listLink, here: listLink(page) };
}

export type CandidatePage = NonNullable<Awaited<ReturnType<typeof loadCandidates>>>;

export function CandidateSearch({ state, q }: { state: CandidateState; q: string }) {
  return (
    <form className="flex flex-wrap items-end gap-2" action="/admin/repos">
      <input type="hidden" name="estado" value={state} />
      <div className="flex max-w-full min-w-0 flex-col gap-1.5">
        <Label htmlFor="q">Buscar por nombre</Label>
        <Input id="q" name="q" defaultValue={q} />
      </div>
      <Button type="submit" variant="outline" className="h-10 rounded-full px-4">
        Buscar
      </Button>
    </form>
  );
}

export function OutOfRange({ list }: { list: Pick<CandidatePage, "outOfRange" | "asked"> }) {
  if (!list.outOfRange) return null;
  return (
    <p role="status" className="text-sm">
      La página {list.asked} no existe: se muestra la primera.
    </p>
  );
}

export function Pager({ page, size, total, href }: { page: number; size: number; total: number; href: (page: number) => string }) {
  if (total <= size) return null;
  return (
    <nav aria-label="Páginas" className="flex flex-wrap items-center gap-3 text-sm">
      {page > 1 && (
        <Link href={href(page - 1)} className="py-0.5 underline">
          ← Anterior
        </Link>
      )}
      <span>
        Página {page} de {Math.ceil(total / size)}
      </span>
      {page * size < total && (
        <Link href={href(page + 1)} className="py-0.5 underline">
          Siguiente →
        </Link>
      )}
    </nav>
  );
}
