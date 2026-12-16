import { Suspense } from "react";
import { untrackRepo, updateRepoCategory } from "../../actions";
import { Flash } from "@/components/admin/flash";
import { AdminGate } from "@/components/admin/gate";
import { danger, input, muted, secondary } from "@/components/admin/ui";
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
      <p className={muted}>{repos.length} repos seguidos. Se sincronizan cada 6 h (métricas, README y releases).</p>
      <ul className="flex flex-col">
        {repos.map((r) => (
          <li key={r.id} className="flex flex-col gap-2 border-b border-neutral-200 py-3 dark:border-neutral-800">
            <div className="flex flex-wrap items-baseline gap-2">
              <a href={r.html_url ?? `https://github.com/${r.full_name}`} rel="noopener noreferrer" className="font-medium underline-offset-4 hover:underline">
                {r.full_name}
              </a>
              <span className="text-xs text-neutral-600 dark:text-neutral-400">
                ★ {r.stars ?? "—"} · sincronizado {formatDateTime(r.last_synced_at)}
                {r.archived && " · archivado"}
              </span>
            </div>
            {r.sync_error && <p className="text-xs text-red-800 dark:text-red-300">Error: {r.sync_error}</p>}
            <div className="flex flex-wrap items-end gap-4">
              <form action={updateRepoCategory} className="flex items-end gap-2">
                <input type="hidden" name="id" value={r.id} />
                <label className="flex flex-col gap-1 text-xs font-medium">
                  Categoría
                  <select className={input} name="category" defaultValue={r.category}>
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {CATEGORY_LABELS[c]}
                      </option>
                    ))}
                  </select>
                </label>
                <button className={secondary}>Guardar</button>
              </form>
              <form action={untrackRepo} className="flex items-end gap-2">
                <input type="hidden" name="id" value={r.id} />
                <label className="flex items-center gap-1 text-xs">
                  <input type="checkbox" name="confirm" /> Confirmo: sus documentos se quitarán
                </label>
                <button className={danger}>Dejar de seguir</button>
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
      <Suspense fallback={<p className="text-sm text-neutral-500">Cargando…</p>}>
        <AdminGate>{() => <Repos />}</AdminGate>
      </Suspense>
    </>
  );
}
