import { Suspense } from "react";
import { applyCategorySuggestions, untrackRepo, updateRepoCategory } from "../../actions";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Flash } from "@/components/admin/flash";
import { AdminGate } from "@/components/admin/gate";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Badge } from "@/components/ui/badge";
import { SubmitButton } from "@/components/ui/submit-button";
import { formatDateTime } from "@/lib/admin/format";
import { getAdminSupabase } from "@/lib/admin/supabase";
import { categoryLabel, categoryMap, selectorOptions } from "@/lib/categories";
import { getCategories } from "@/lib/get-categories";

type Repo = {
  id: string;
  full_name: string;
  html_url: string | null;
  category: string;
  stars: number | null;
  last_synced_at: string | null;
  sync_error: string | null;
  archived: boolean;
};

type Suggestion = {
  repo_id: string;
  full_name: string;
  current_category: string;
  suggested_category: string;
  matched_keyword: string;
};

async function Repos() {
  const supabase = await getAdminSupabase();
  const { data, error } = await supabase
    .from("github_repos")
    .select("id, full_name, html_url, category, stars, last_synced_at, sync_error, archived")
    .eq("tracked", true)
    .order("category")
    .order("full_name");
  const cats = await getCategories();
  if (error || !cats.ok) return <p role="alert">No se han podido cargar los repos.</p>;
  const repos = (data ?? []) as Repo[];
  // A failed suggestion query only hides the preview: the rest of the page still works.
  const { data: sugData } = await supabase.rpc("admin_category_suggestions");
  const suggestions = (sugData ?? []) as Suggestion[];
  const labels = categoryMap(cats.categories);
  const preChecked = suggestions.filter((s) => s.suggested_category === "store").length;
  return (
    <div className="flex flex-col gap-3">
      {suggestions.length > 0 && (
        <details className="rounded-md border p-3" open={suggestions.length <= 8}>
          <summary className="cursor-pointer text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2">
            {suggestions.length === 1 ? "1 repo coincide con otra categoría" : `${suggestions.length} repos coinciden con otra categoría`}
          </summary>
          <form action={applyCategorySuggestions} className="mt-3 flex flex-col gap-3">
            <input type="hidden" name="return_to" value="/admin/repos" />
            <p className="text-sm text-muted-foreground">
              Según las palabras clave de las categorías. Solo vienen marcados los que pasan a Store ({preChecked}); revisa el resto antes de aplicar.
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
                    className="mt-0.5 size-5 shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2"
                  />
                  <label htmlFor={`sug-${s.repo_id}`} className="flex min-h-6 flex-col gap-0.5 text-sm">
                    <span className="font-medium">{s.full_name}</span>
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
                variant="default"
                size="sm"
              >
                Aplicar sugerencias
              </ConfirmDialog>
            </div>
          </form>
        </details>
      )}
      <p className="text-sm text-muted-foreground">{repos.length} repos seguidos. Se sincronizan cada 6 h (métricas, README y releases).</p>
      <p className="text-sm text-muted-foreground">
        «Dejar de seguir» afecta solo a ese repo: sus documentos se quitan en la próxima sincronización.
      </p>
      <ul className="flex flex-col">
        {repos.map((r) => (
          <li key={r.id} className="flex flex-col gap-2 border-b py-3">
            <div className="flex flex-wrap items-baseline gap-2">
              <a href={r.html_url ?? `https://github.com/${r.full_name}`} rel="noopener noreferrer" className="font-medium underline-offset-4 hover:underline">
                {r.full_name}
              </a>
              <span className="text-xs text-muted-foreground">
                ★ {r.stars ?? "—"} · sincronizado {formatDateTime(r.last_synced_at)}
              </span>
              {r.archived && <Badge variant="outline">Archivado</Badge>}
            </div>
            {r.sync_error && <p className="text-xs text-destructive">Error: {r.sync_error}</p>}
            <div className="flex flex-wrap items-end gap-4">
              <form action={updateRepoCategory} className="flex items-end gap-2">
                <input type="hidden" name="id" value={r.id} />
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`cat-${r.id}`} className="text-xs">
                    Categoría
                  </Label>
                  <NativeSelect id={`cat-${r.id}`} aria-label={`Categoría de ${r.full_name}`} name="category" defaultValue={r.category} size="sm">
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
              </form>
              {/* Reversible (the repo can be followed again), so no confirmation: SPEC012 / D4. */}
              <form action={untrackRepo} className="flex flex-wrap items-center gap-2">
                <input type="hidden" name="id" value={r.id} />
                <SubmitButton size="sm" variant="outline" pendingText="Quitando…" aria-label={`Dejar de seguir ${r.full_name}`}>
                  Dejar de seguir
                </SubmitButton>
              </form>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** SPEC006 / RF14 — Tracked GitHub repos: category and untrack. */
export default function ReposPage({ searchParams }: PageProps<"/admin/repos">) {
  return (
    <>
      <h1 className="text-2xl font-semibold">Repos seguidos</h1>
      <Suspense fallback={null}>
        <Flash searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Cargando…</p>}>
        <AdminGate>{() => <Repos />}</AdminGate>
      </Suspense>
    </>
  );
}
