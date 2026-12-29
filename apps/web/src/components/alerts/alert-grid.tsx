import type { Alert } from "@/lib/alerts";
import { bentoLayout } from "@/lib/alerts-layout";
import { Stagger } from "@/components/motion/reveal";
import { AlertItem } from "./alert-item";

/**
 * Bento Grid of alerts (SPEC012 / RF11): 1 column on mobile, 2 on `md`, 4 on `lg`. The alerts arrive
 * ordered by importance and age, and the DOM keeps that order (no `grid-auto-flow: dense`), so the
 * reading order equals the visual order. Size comes from `alertScore` (see `bentoLayout`).
 */
export function AlertGrid({ alerts, now, compact = false }: { alerts: Alert[]; now: Date; compact?: boolean }) {
  const layout = bentoLayout(alerts.map((a) => a.alertScore));
  return (
    // The key replays the entrance when the type filter changes the list.
    <Stagger key={alerts.map((a) => a.url + a.type).join()} as="ul" each={!compact} className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
      {alerts.map((a, i) => (
        <AlertItem key={a.url + a.type} alert={a} now={now} layout={layout[i]} compact={compact} priority={!compact && i < 2} />
      ))}
    </Stagger>
  );
}
