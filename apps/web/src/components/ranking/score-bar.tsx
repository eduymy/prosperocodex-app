import { formatScore } from "@/lib/ranking";

/** Score 0–100 as a bar plus its number (D3); the number is the accessible text. */
export function ScoreBar({ score }: { score: number }) {
  const width = Math.max(0, Math.min(100, score));
  return (
    <div className="flex items-center gap-2">
      <div aria-hidden="true" className="h-2 w-24 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800">
        <div className="h-full rounded-full bg-sky-600 dark:bg-sky-400" style={{ width: `${width}%` }} />
      </div>
      <span className="w-10 text-right font-mono text-sm tabular-nums">
        <span className="sr-only">Score </span>
        {formatScore(score)}
      </span>
    </div>
  );
}
