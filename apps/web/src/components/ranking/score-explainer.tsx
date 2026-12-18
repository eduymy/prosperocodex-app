import { formatRelative } from "@/lib/ranking";
import { fallbackText, scoreWeights, type ScoreSettings } from "@/lib/score-explainer";

type Props = { settings: ScoreSettings; updatedAt: string | null; now: Date };

/** SPEC013 / RF2 — What the score measures, with the weights read from `score_settings` and "actualizado hace…". */
export function ScoreExplainer({ settings, updatedAt, now }: Props) {
  const weights = scoreWeights(settings);
  return (
    <section aria-labelledby="score-title" className="flex flex-col gap-3 rounded-xl border bg-card p-4 text-card-foreground">
      <h2 id="score-title" className="text-lg font-semibold">
        Cómo se calcula el score
      </h2>
      <p className="text-sm text-muted-foreground">
        El score (0–100) mide la <strong className="font-medium text-foreground">actividad reciente</strong> de cada app, no su fama
        histórica. Cada métrica se normaliza (escala logarítmica, entre 0 y el máximo del ranking) antes de ponderarla, para que un
        repo enorme no aplaste al resto.
      </p>
      <ul className="grid gap-2 sm:grid-cols-3">
        {weights.map((w) => (
          <li key={w.key} className="rounded-lg bg-muted p-3">
            <p className="font-mono text-2xl font-semibold tabular-nums">{w.percent} %</p>
            <p className="text-sm font-medium">{w.label}</p>
            <p className="text-xs text-muted-foreground">{w.description}</p>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">
        {fallbackText(settings)} La tendencia de estrellas se calcula sobre {settings.trend_window_days} días.
      </p>
      {updatedAt && (
        <p className="text-xs text-muted-foreground">
          Datos de GitHub actualizados <time dateTime={updatedAt}>{formatRelative(updatedAt, now)}</time>.
        </p>
      )}
    </section>
  );
}
