import { randomUUID } from "node:crypto";
import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { applyCategorySuggestions, untrackRepo, updateRepoCategory } from "@/app/admin/actions/repos";
import { OutOfRange, Pager, type ListParams } from "@/components/admin/repos/candidate-data";
import { RowForm, RowList, RowNote } from "@/components/admin/row-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { SubmitButton } from "@/components/ui/submit-button";
import { formatDateTime, pageOf } from "@/lib/admin/format";
import { getAdminSupabase } from "@/lib/admin/supabase";
import { likePattern, ORIGINS, originLabel, TRACKED_PAGE_SIZE, trackedFilters, trackedHref } from "@/lib/admin/tracked-repos";
import { categoryLabel, categoryMap, selectorOptions } from "@/lib/categories";
import { getCategories } from "@/lib/get-categories";

/** SPEC006 / RF14 — Tracked GitHub repos: category, untrack and re-classification. */
type Repo = {
  id: string;
  full_name: string;
  html_url: string | null;
  category: string;
  stars: number | null;
  last_synced_at: string | null;
  sync_error: string | null;
  archived: boolean;
  origin: string;
};

type Suggestion = {
  repo_id: string;
  full_name: string;
  current_category: string;
  suggested_category: string;
  matched_keyword: string;
};

export async function TrackedTab({ params }: { params: ListParams }) {
  const filters = trackedFilters(params);
  const supabase = await getAdminSupabase();
  const load = (page: number) => {
    const { from, to } = pageOf(String(page), TRACKED_PAGE_SIZE);
    let query = supabase
      .from("github_repos")
      .select("id, full_name, html_url, category, stars, last_synced_at, sync_error, archived, origin", { count: "exact" })
      .eq("tracked", true)
      // Repos with a sync error go first (the inbox links here to fix them).
      .order("sync_error", { nullsFirst: false })
      .order("category")
      .order("full_name")
      .range(from, to);
    if (filters.origin) query = query.eq("origin", filters.origin);
    if (filters.q) query = query.ilike("full_name", likePattern(filters.q));
    return query;
  };
  const result = await load(filters.page);
  const outOfRange = filters.page > 1 && (result.error?.code === "PGRST103" || (!result.error && result.data?.length === 0));
  const { data, count, error } = outOfRange ? await load(1) : result;
  const cats = await getCategories();
  if (error || !cats.ok) return <p role="alert">No se han podido cargar los repos.</p>;
  const repos = (data ?? []) as Repo[];
  const total = count ?? 0;
  const page = outOfRange ? 1 : filters.page;
  const here = trackedHref({ ...filters, page });
  const filtered = !!(filters.q || filters.origin);
  // A failed suggestion query only hides the preview: the rest of the page still works.
  const { data: sugData } = await supabase.rpc("admin_category_suggestions");
  const suggestions = (sugData ?? []) as Suggestion[];
  const labels = categoryMap(cats.categories);
  const preChecked = suggestions.filter((s) => s.suggested_category === "store").length;
  return (
    <div className="flex flex-col gap-3">
      <form action="/admin/repos" className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="estado" value="seguidos" />
        <div className="flex max-w-xs min-w-0 flex-1 basis-60 flex-col gap-1.5">
          <Label htmlFor="q">Buscar por nombre</Label>
          <Input id="q" name="q" defaultValue={filters.q} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="origen">Origen</Label>
          <NativeSelect key={filters.origin} id="origen" name="origen" defaultValue={filters.origin}>
            <NativeSelectOption value="">Todos</NativeSelectOption>
            {ORIGINS.map(([value, label]) => (
              <NativeSelectOption key={value} value={value}>
                {label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <Button type="submit" variant="outline" className="h-10 rounded-full px-4">
          Filtrar
        </Button>
        {filtered && (
          <Link href="/admin/repos?estado=seguidos" className="py-2 text-sm underline underline-offset-4">
            Quitar filtros
          </Link>
        )}
      </form>
      {suggestions.length > 0 && (
        <details className="rounded-md border p-3" open={suggestions.length <= 8}>
          <summary className="cursor-pointer text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2">
            {suggestions.length === 1 ? "1 repo coincide con otra categoría" : `${suggestions.length} repos coinciden con otra categoría`}
          </summary>
          <form action={applyCategorySuggestions} className="mt-3 flex flex-col gap-3">
            <input type="hidden" name="return_to" value={here} />
            <p className="text-sm text-muted-foreground">
              Según las palabras clave de las categorías.{" "}
              {preChecked > 0 ? `Solo vienen marcados los que pasan a Store (${preChecked}); revisa el resto antes de aplicar.` : "Ninguno viene marcado: marca los que quieras cambiar."}
            </p>
            <ul className="flex flex-col">
              {suggestions.map((s) => (
                <li key={s.repo_id} className="flex items-start gap-3 border-b py-2">
                  <input
                    type="checkbox"
                    id={`sug-${s.repo_id}`}
                    name="repo_id"
                    value={s.repo_id}
                    defaultChecked={s.suggested_category === "store"}
                    className="mt-0.5 size-5 shrink-0 accent-action focus-visible:outline-2 focus-visible:outline-offset-2"
                  />
                  <label htmlFor={`sug-${s.repo_id}`} className="flex min-h-6 min-w-0 flex-col gap-0.5 text-sm break-words">
                    <span className="font-medium break-all">{s.full_name}</span>
                    <span>
                      {categoryLabel(labels, s.current_category)} → {categoryLabel(labels, s.suggested_category)}
                    </span>
                    <span className="text-xs text-muted-foreground">Coincide con la palabra «{s.matched_keyword}»</span>
                  </label>
                </li>
              ))}
            </ul>
            <div>
              <ConfirmDialog
                itemLabel="las sugerencias marcadas"
                description="Cambia la categoría de los repos marcados. Podrás volver a cambiarla a mano desde cada repo."
                verb="Aplicar"
                confirmText="Aplicar sugerencias"
                pendingText="Aplicando…"
                variant="outline"
                size="sm"
              >
                Aplicar sugerencias
              </ConfirmDialog>
            </div>
          </form>
        </details>
      )}
      <OutOfRange list={{ outOfRange, asked: filters.page }} />
      <p id="seguidos-lista" className="rounded-sm text-sm text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {total === 1 ? "1 repo seguido" : `${total} repos seguidos`}
        {filtered ? " con este filtro" : ""}. Las métricas se miran cada 6 h; el README y las releases se vuelven a leer si el repo ha cambiado.
      </p>
      <p className="text-sm text-muted-foreground">
        «Dejar de seguir» afecta solo a ese repo: sus documentos se quitan en la próxima sincronización. Uno del catálogo no vuelve a entrar solo.
      </p>
      {repos.length === 0 && <p className="text-sm text-muted-foreground">No hay repos en esta vista.</p>}
      <RowList stamp={randomUUID()} headingId="seguidos-lista">
      <ul className="flex flex-col">
        {repos.map((r) => (
          <li key={r.id} data-row={r.id} className="flex flex-col gap-1.5 border-b py-2.5 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between lg:gap-x-4">
            <RowNote row={r.id} at="start" />
            <div className="flex min-w-0 flex-col gap-1 lg:flex-1">
              <div className="flex flex-wrap items-baseline gap-2">
                <a href={r.html_url ?? `https://github.com/${r.full_name}`} rel="noopener noreferrer" className="min-w-0 font-medium break-all underline-offset-4 hover:underline">
                  {r.full_name}
                </a>
                <Badge variant="outline">
                  <span className="sr-only">Origen: </span>
                  {originLabel(r.origin)}
                </Badge>
                {r.archived && <Badge variant="outline">Archivado</Badge>}
                <span className="text-xs text-muted-foreground">
                  ★ {r.stars ?? "—"} · sincronizado {formatDateTime(r.last_synced_at)}
                </span>
              </div>
              {r.sync_error && (
                <p className="flex items-start gap-1.5 text-xs break-words text-destructive">
                  <TriangleAlert aria-hidden className="size-4 shrink-0" />
                  <span>Error de sincronización: {r.sync_error}</span>
                </p>
              )}
            </div>
            <div className="flex shrink-0 flex-wrap items-end gap-2 sm:gap-4">
              <RowForm action={updateRepoCategory} name="updateRepoCategory" row={r.id} label={r.full_name} className="flex items-end gap-2">
                <input type="hidden" name="id" value={r.id} />
                <input type="hidden" name="return_to" value={here} />
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`cat-${r.id}`} className="sr-only">
                    Categoría
                  </Label>
                  <NativeSelect data-row-focus id={`cat-${r.id}`} aria-label={`Categoría de ${r.full_name}`} name="category" defaultValue={r.category} size="sm">
                    {selectorOptions(cats.categories, r.category).map((c) => (
                      <NativeSelectOption key={c.slug} value={c.slug}>
                        {c.label}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </div>
                <SubmitButton size="sm" variant="outline" pendingText="Guardando…" aria-label={`Guardar categoría de ${r.full_name}`}>
                  Guardar
                </SubmitButton>
              </RowForm>
              <RowForm action={untrackRepo} name="untrackRepo" row={r.id} label={r.full_name} className="flex flex-wrap items-center gap-2">
                <input type="hidden" name="id" value={r.id} />
                <input type="hidden" name="return_to" value={here} />
                {/* SPEC012 / D4: no confirmation for what can be followed again. A catalog one never comes
                    back on its own (SPEC030 / D10), so it asks first. */}
                {r.origin === "catalog" ? (
                  <ConfirmDialog
                    itemLabel={`el repo ${r.full_name}`}
                    verb="Dejar de seguir"
                    confirmText="Dejar de seguir"
                    description="Viene del catálogo y no volverá a entrar solo. Sus documentos se quitan en la próxima sincronización."
                    pendingText="Quitando…"
                    variant="outline"
                    size="sm"
                    aria-label={`Dejar de seguir ${r.full_name}`}
                  >
                    Dejar de seguir
                  </ConfirmDialog>
                ) : (
                  <SubmitButton size="sm" variant="outline" pendingText="Quitando…" aria-label={`Dejar de seguir ${r.full_name}`}>
                    Dejar de seguir
                  </SubmitButton>
                )}
              </RowForm>
            </div>
            <RowNote row={r.id} at="end" />
          </li>
        ))}
      </ul>
      </RowList>
      <Pager page={page} size={TRACKED_PAGE_SIZE} total={total} href={(p) => trackedHref({ ...filters, page: p })} />
    </div>
  );
}
