import { Suspense } from "react";
import { untrackRepo, updateRepoCategory } from "../../actions";
import { Flash } from "@/components/admin/flash";
import { AdminGate } from "@/components/admin/gate";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Badge } from "@/components/ui/badge";
import { SubmitButton } from "@/components/ui/submit-button";
import { formatDateTime } from "@/lib/admin/format";
import { getAdminSupabase } from "@/lib/admin/supabase";
import { CATEGORIES } from "@/lib/admin/validation";
import { CATEGORY_LABELS } from "@/lib/ranking";

type Repo = {
  id: string;
  full_name: string;
  html_url: string | null;
  category: (typeof CATEGORIES)[number];
  stars: number | null;
  last_synced_at: string | null;
  sync_error: string | null;
  archived: boolean;
};

async function Repos() {
  const supabase = await getAdminSupabase();
  const { data, error } = await supabase
    .from("github_repos")
    .select("id, full_name, html_url, category, stars, last_synced_at, sync_error, archived")
    .eq("tracked", true)
    .order("category")
    .order("full_name");
  if (error) return <p role="alert">No se han podido cargar los repos.</p>;
  const repos = (data ?? []) as Repo[];
  return (
    <div className="flex flex-col gap-3">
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
                    {CATEGORIES.map((c) => (
                      <NativeSelectOption key={c} value={c}>
                        {CATEGORY_LABELS[c]}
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
