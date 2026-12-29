import { ChevronDown } from "lucide-react";
import { formatRelative } from "@/lib/ranking";
import { fallbackText, scoreWeights, type ScoreSettings } from "@/lib/score-explainer";

type Props = { settings: ScoreSettings; updatedAt: string | null; now: Date };

/**
 * SPEC013 / RF2 — What the score measures, with the weights read from `score_settings` and "actualizado hace…".
 * The explanation is folded in a native <details> so it does not push the ranking down; the date stays visible.
 */
export function ScoreExplainer({ settings, updatedAt, now }: Props) {
  const weights = scoreWeights(settings);
  return (
    // -mb-4 halves the page's gap: folded, this is a single line above the list.
    <section aria-labelledby="score-title" className="-mb-4 flex flex-wrap items-center justify-between gap-x-4">
      <details className="group max-w-full open:w-full">
        <summary className="flex min-h-10 w-fit max-w-full cursor-pointer items-center gap-2 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background">
          <ChevronDown aria-hidden className="size-4 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
          <h2 id="score-title" className="min-w-0 text-sm font-medium wrap-break-word">
            Cómo se calcula el score
          </h2>
        </summary>
        <div className="flex flex-col gap-3 py-2">
          <p className="text-sm text-muted-foreground">
            El score (0–100) mide la <strong className="font-medium text-foreground">actividad reciente</strong> de cada app, no su fama
            histórica. Cada métrica se normaliza (escala logarítmica, entre 0 y el máximo del ranking) antes de ponderarla, para que un
            repo enorme no aplaste al resto.
          </p>
          <ul className="grid gap-2 sm:grid-cols-3">
            {weights.map((w) => (
              <li key={w.key} className="flex flex-wrap items-baseline gap-x-2 rounded-lg bg-muted px-3 py-2 sm:flex-col sm:items-start sm:p-3">
                <p className="font-mono text-base font-semibold tabular-nums sm:text-2xl">{w.percent} %</p>
                <p className="text-sm font-medium">{w.label}</p>
                <p className="w-full text-xs text-muted-foreground">{w.description}</p>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">
            {fallbackText(settings)} La tendencia de estrellas se calcula sobre {settings.trend_window_days} días.
          </p>
        </div>
      </details>
      {updatedAt && (
        <p className="text-xs text-muted-foreground">
          Datos de GitHub actualizados <time dateTime={updatedAt}>{formatRelative(updatedAt, now)}</time>.
        </p>
      )}
    </section>
  );
}
