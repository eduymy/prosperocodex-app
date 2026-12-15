import { io } from "next/cache";
import { getRankingRows } from "@/lib/get-ranking";
import { buildRanking, formatRelative, parseCategory } from "@/lib/ranking";
import { AppRow } from "./app-row";
import { CategoryTabs } from "./category-tabs";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** SPEC003 / RF4 — "Top apps activas" section, filtered by `?categoria=`. */
export async function TopApps({ searchParams }: Props) {
  const parsed = parseCategory((await searchParams).categoria);
  const category = parsed === "invalid" ? null : parsed; // unknown category → "Todas"
  const result = await getRankingRows();
  await io(); // "hace X" must be computed per request, not baked into the shell
  const now = new Date();

  if (!result.ok) {
    return (
      <p role="status" className="rounded border border-neutral-300 p-4 text-sm text-neutral-600 dark:border-neutral-700 dark:text-neutral-300">
        No se ha podido cargar el ranking ahora mismo. Inténtalo de nuevo en unos minutos.
      </p>
    );
  }

  const ranking = buildRanking(result.rows, category);

  if (result.rows.length === 0) {
    return <p className="text-sm text-neutral-600 dark:text-neutral-300">Todavía no hay datos de GitHub.</p>;
  }

  return (
    <div className="flex flex-col gap-6">
      {ranking.updatedAt && (
        <p className="text-sm text-neutral-600 dark:text-neutral-300">
          Actualizado <time dateTime={ranking.updatedAt}>{formatRelative(ranking.updatedAt, now)}</time>
        </p>
      )}

      <section aria-labelledby="top-apps" className="flex flex-col gap-4">
        <h2 id="top-apps" className="text-xl font-semibold">Top apps activas</h2>
        <CategoryTabs categories={ranking.categories} active={category} />
        {ranking.items.length > 0 ? (
          <ol className="flex flex-col">
            {ranking.items.map((app) => (
              <AppRow
                key={app.full_name}
                app={app}
                position={app.position}
                trendWindowDays={result.trendWindowDays}
                now={now}
              />
            ))}
          </ol>
        ) : (
          <p className="text-sm text-neutral-600 dark:text-neutral-300">No hay apps activas en esta categoría.</p>
        )}
      </section>

      {ranking.archived.length > 0 && (
        <section aria-labelledby="archived-apps" className="flex flex-col gap-2">
          <h2 id="archived-apps" className="text-lg font-semibold">Archivados</h2>
          <p className="text-sm text-neutral-600 dark:text-neutral-300">
            Repos que su autor ha archivado: ya no reciben cambios y no entran en el ranking.
          </p>
          <ul className="flex flex-col">
            {ranking.archived.map((app) => (
              <AppRow key={app.full_name} app={app} trendWindowDays={result.trendWindowDays} now={now} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
