import { AnimatedNumber } from "@/components/motion/animated-number";
import { GrowBar } from "@/components/motion/draw-path";
import { formatScore } from "@/lib/ranking";

/** Score 0–100 as a bar plus its number (D3); the number is the accessible text. */
export function ScoreBar({ score }: { score: number }) {
  const width = Math.max(0, Math.min(100, score));
  return (
    <div className="flex min-w-0 items-center gap-2">
      <div aria-hidden="true" className="h-2 w-24 min-w-0 overflow-hidden rounded-full bg-muted ring-1 ring-input">
        <GrowBar className="block h-full rounded-full bg-foreground" style={{ width: `${width}%` }} />
      </div>
      <span className="min-w-10 shrink-0 text-right font-mono text-sm tabular-nums">
        <span className="sr-only">Score </span>
        <AnimatedNumber value={score} decimals={1} finalText={formatScore(score)} />
      </span>
    </div>
  );
}
