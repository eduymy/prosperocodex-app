import type { Metadata } from "next";
import { io } from "next/cache";
import { AlertTriangle } from "lucide-react";
import { Suspense } from "react";
import { CategoryTabs } from "@/components/ranking/category-tabs";
import { RankingList } from "@/components/ranking/ranking-list";
import { ScoreExplainer } from "@/components/ranking/score-explainer";
import { SiteHeader } from "@/components/site-header";
import { getActivityTrends } from "@/lib/get-activity-trend";
import { getRankingRows } from "@/lib/get-ranking";
import { getScoreSettings } from "@/lib/get-score-settings";
import { buildRanking, CATEGORY_LABELS, parseCategory } from "@/lib/ranking";

export const metadata: Metadata = {
  title: "Ranking · Prospero Codex",
  description: "Apps y herramientas de la scene de PS5 ordenadas por actividad reciente: estrellas, commits y releases.",
};

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

async function RankingContent({ searchParams }: Props) {
  const parsed = parseCategory((await searchParams).categoria);
  const category = parsed === "invalid" ? null : parsed; // unknown category → "Todas", with a notice
  const [result, scoreSettings] = await Promise.all([getRankingRows(), getScoreSettings()]);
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

  const ranking = buildRanking(result.rows, category);
  // All repos, whatever the category filter, so the cached query is the same for every tab.
  const activity = await getActivityTrends(result.rows.map((r) => r.full_name).sort(), result.trendWindowDays);
  const trends = activity.ok ? activity.trends : {};

  return (
    <div className="flex flex-col gap-8">
      {scoreSettings.ok && <ScoreExplainer settings={scoreSettings.settings} updatedAt={ranking.updatedAt} now={now} />}

      <section aria-labelledby="top-apps" className="flex flex-col gap-4">
        <h2 id="top-apps" className="text-xl font-semibold">
          {category ? `Top apps activas · ${CATEGORY_LABELS[category]}` : "Top apps activas"}
        </h2>
        {parsed === "invalid" && (
          <p role="status" className="flex w-fit items-center gap-2 rounded-lg bg-warning px-3 py-2 text-sm text-warning-foreground">
            <AlertTriangle aria-hidden className="size-4 shrink-0" />
            Esa categoría no existe: se muestran todas.
          </p>
        )}
        <CategoryTabs categories={ranking.categories} active={category} />
        {ranking.items.length > 0 ? (
          <RankingList items={ranking.items} trendWindowDays={result.trendWindowDays} now={now} trends={trends} />
        ) : (
          <p className="text-sm text-muted-foreground">No hay apps activas en esta categoría.</p>
        )}
      </section>

      {ranking.archived.length > 0 && (
        <section aria-labelledby="archived-apps" className="flex flex-col gap-2">
          <h2 id="archived-apps" className="text-lg font-semibold">
            Archivados
          </h2>
          <p className="text-sm text-muted-foreground">
            Repos que su autor ha archivado: ya no reciben cambios y no entran en el ranking.
          </p>
          <RankingList items={ranking.archived} trendWindowDays={result.trendWindowDays} now={now} trends={trends} ordered={false} />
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
          <h1 className="text-3xl font-semibold">Ranking de apps</h1>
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
