import { ChevronDown } from "lucide-react";
import { AlertCard } from "@/components/alerts/alert-card";
import { AlertDays } from "@/components/alerts/alert-days";
import { AlertTypeBadge } from "@/components/alerts/alert-type-badge";
import { AppsGroup } from "@/components/alerts/apps-group";
import { Stagger } from "@/components/motion/reveal";
import { listKey, type AlertsView } from "@/lib/alerts-groups";
import { cardSpans } from "@/lib/alerts-layout";
import { cn } from "@/lib/utils";

/** Featured cards, app groups and days of `buildAlertsView` (SPEC026). */
export function AlertsBoard({ view, now }: { view: AlertsView; now: Date }) {
  const featured = new Set(view.cards.map((u) => u.id));
  const spans = cardSpans(view.cards.length);
  // Folding the older days must not hide that there are risk warnings inside (D4).
  const olderRisks = view.olderDays.flatMap((d) => d.units.flatMap((u) => u.items)).filter((a) => a.type === "warning");
  const cards = view.cards.length > 0 && (
    <Stagger key={listKey(view.cards)} each as="ul" className="grid grid-cols-1 gap-3 has-[details[open]]:items-start sm:grid-cols-12 sm:gap-4">
      {view.cards.map((unit, i) => (
        <AlertCard key={unit.id} unit={unit} now={now} span={spans[i]} priority={i < 2} />
      ))}
    </Stagger>
  );
  return (
    <>
      {view.mode === "days" && cards ? (
        <section aria-labelledby="destacadas" className="flex flex-col gap-3">
          <h2 id="destacadas" className="font-display text-[1.375rem] font-bold wrap-anywhere">
            Destacadas
          </h2>
          {cards}
        </section>
      ) : (
        cards
      )}
      {view.appGroups.length > 0 && (
        <Stagger key={listKey(view.appGroups)} each as="ul" className="grid grid-cols-1 gap-3">
          {view.appGroups.map((unit) => (
            <AppsGroup key={unit.id} unit={unit} now={now} />
          ))}
        </Stagger>
      )}
      {view.days.length > 0 && (
        <section aria-labelledby="por-dias" className={cn("flex flex-col gap-5", cards && "mt-8 border-t-2 border-field-line pt-8 sm:mt-10 sm:pt-10")}>
          <h2 id="por-dias" className="font-display text-[1.375rem] font-bold wrap-anywhere">
            Día a día
          </h2>
          <AlertDays days={view.days} now={now} featured={featured} />
          {view.olderDays.length > 0 && (
            <details className="group/older border-t pt-5">
              <summary className="mx-auto flex min-h-10 w-fit max-w-full cursor-pointer list-none flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-3xl py-1.5 text-center border border-field-line bg-field px-3 sm:px-5 font-semibold outline-none hover:bg-field-tint focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background [&::-webkit-details-marker]:hidden">
                {view.olderCount === 1 ? "1 alerta de días anteriores" : `${view.olderCount} alertas de días anteriores`}
                {olderRisks.length > 0 && <AlertTypeBadge icon={olderRisks[0].icon} tone={olderRisks[0].tone} label={`${olderRisks[0].label}: ${olderRisks.length}`} className="h-auto max-w-full shrink whitespace-normal" />}
                <ChevronDown aria-hidden className="size-4 shrink-0 transition-transform group-open/older:rotate-180" />
              </summary>
              <div className="flex flex-col gap-5 pt-5">
                <AlertDays days={view.olderDays} now={now} featured={featured} />
              </div>
            </details>
          )}
        </section>
      )}
    </>
  );
}
