import type { Metadata } from "next";
import { io } from "next/cache";
import { AlertTriangle } from "lucide-react";
import { Suspense } from "react";
import { CategoryTabs } from "@/components/ranking/category-tabs";
import { RankingList } from "@/components/ranking/ranking-list";
import { RankingPager } from "@/components/ranking/ranking-pager";
import { ScoreExplainer } from "@/components/ranking/score-explainer";
import { SiteHeader } from "@/components/site-header";
import { getActivityTrends } from "@/lib/get-activity-trend";
import { getCategories } from "@/lib/get-categories";
import { getRankingRows } from "@/lib/get-ranking";
import { getScoreSettings } from "@/lib/get-score-settings";
import { categoryLabel, categoryMap } from "@/lib/categories";
import { buildRanking, categoryTabs, paginate, parseCategory } from "@/lib/ranking";

export const metadata: Metadata = {
  title: "Ranking · Prospero Codex",
  description: "Apps y herramientas de la scene de PS5 ordenadas por actividad reciente: estrellas, commits y releases.",
};

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

async function RankingContent({ searchParams }: Props) {
  const { categoria: param, pagina } = await searchParams;
  const [result, scoreSettings, categories] = await Promise.all([getRankingRows(), getScoreSettings(), getCategories()]);
  await io(); // "hace X" must be computed per request, not baked into the shell
  const now = new Date();

  if (!result.ok) {
    return (
      <p role="status" className="rounded-md border p-4 text-sm text-muted-foreground">
        No se ha podido cargar el ranking ahora mismo. Inténtalo de nuevo en unos minutos.
      </p>
    );
  }
  if (result.rows.length === 0) {
    return <p className="text-sm text-muted-foreground">Todavía no hay datos de GitHub.</p>;
  }

  // Tabs: the enabled categories, the most used first. A disabled one keeps its label in the rows but has no tab (D6).
  const tabs = categoryTabs(categories.ok ? categories.categories : null, result.rows);
  const labels = categories.ok ? categoryMap(categories.categories) : null;
  const parsed = parseCategory(param, tabs.map((t) => t.slug));
  const category = parsed === "invalid" ? null : parsed; // unknown category → "Todas", with a notice
  const ranking = buildRanking(result.rows, category);
  const list = paginate(ranking.items, pagina);
  // All repos, whatever the category filter, so the cached query is the same for every tab.
  const activity = await getActivityTrends(result.trendWindowDays);
  const trends = activity.ok ? activity.trends : {};

  return (
    <div className="flex flex-col gap-8">
      {scoreSettings.ok && <ScoreExplainer settings={scoreSettings.settings} updatedAt={ranking.updatedAt} now={now} />}

      <section aria-labelledby="top-apps" className="flex flex-col gap-4">
        <h2 id="top-apps" tabIndex={-1} className="text-xl font-semibold focus:outline-none">
          {category ? `Top apps activas · ${labels ? categoryLabel(labels, category) : category}` : "Top apps activas"}
        </h2>
        {parsed === "invalid" && (
          <p role="status" className="flex w-fit items-center gap-2 rounded-lg bg-warning px-3 py-2 text-sm text-warning-foreground">
            <AlertTriangle aria-hidden className="size-4 shrink-0" />
            Esa categoría no existe: se muestran todas.
          </p>
        )}
        <CategoryTabs tabs={tabs} active={category} />
        {list.missing && (
          <p role="status" className="text-sm">
            Esa página no existe: se muestra la primera.
          </p>
        )}
        {list.items.length > 0 ? (
          <>
            {/* The key remounts the staggered list, so the rows of another page are revealed. */}
            <RankingList key={`${category ?? ""}:${list.page}`} items={list.items} trendWindowDays={result.trendWindowDays} now={now} trends={trends} categories={labels} />
            <RankingPager category={category} page={list.page} pages={list.pages} />
          </>
        ) : (
          <p className="text-sm text-muted-foreground">No hay apps activas en esta categoría.</p>
        )}
      </section>

      {/* After the ranked ones: at the end of the last page. */}
      {list.page === list.pages && ranking.archived.length > 0 && (
        <section aria-labelledby="archived-apps" className="flex flex-col gap-2">
          <h2 id="archived-apps" className="text-lg font-semibold">
            Archivados
          </h2>
          <p className="text-sm text-muted-foreground">
            Repos que su autor ha archivado: ya no reciben cambios y no entran en el ranking.
          </p>
          <RankingList items={ranking.archived} trendWindowDays={result.trendWindowDays} now={now} trends={trends} categories={labels} ordered={false} />
        </section>
      )}
    </div>
  );
}

/** SPEC013 / RF2 — The full activity ranking (moved from the home), filterable by `?categoria=` without JS. */
export default function RankingPage({ searchParams }: PageProps<"/ranking">) {
  return (
    <>
      <SiteHeader current="/ranking" />
      <main id="contenido" tabIndex={-1} className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-8 focus:outline-none sm:px-8">
        <header>
          <h1 className="font-display text-3xl font-bold">Ranking de apps</h1>
          <p className="text-muted-foreground">
            Las apps y herramientas de la scene de PS5 que más se mueven ahora, ordenadas por actividad. Cada nombre enlaza a su repositorio.
          </p>
        </header>
        <Suspense fallback={<p className="text-sm text-muted-foreground">Cargando ranking…</p>}>
          <RankingContent searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}
