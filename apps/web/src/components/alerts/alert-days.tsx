import { AlertRow } from "@/components/alerts/alert-row";
import { AppsGroup } from "@/components/alerts/apps-group";
import { Stagger } from "@/components/motion/reveal";
import { listKey, type AlertDay } from "@/lib/alerts-groups";
import { cn } from "@/lib/utils";

/** "martes 29 de diciembre" for today and yesterday; the other headings already say the day, so only the month. */
function dayDate(day: AlertDay): string {
  const [dayPart, month] = day.fullDate.split(" de ");
  return day.label === "Hoy" || day.label === "Ayer" ? `${dayPart} de ${month}` : month;
}

/** One section per day with its `h2` (D3): the heading on the side on wide screens, rows in two columns from `sm`. */
export function AlertDays({ days, now }: { days: AlertDay[]; now: Date }) {
  return days.map((day) => (
    <section
      key={day.key}
      aria-labelledby={`dia-${day.key}`}
      className="grid grid-cols-1 gap-2 border-t pt-5 min-[56.25rem]:grid-cols-[9.25rem_minmax(0,1fr)] min-[56.25rem]:gap-4"
    >
      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 min-[56.25rem]:sticky min-[56.25rem]:top-20 min-[56.25rem]:flex-col min-[56.25rem]:self-start">
        <h2 id={`dia-${day.key}`} className={cn("font-display text-[1.1875rem] font-bold", day.isToday && "text-[1.875rem] text-action")}>
          {day.label}
        </h2>
        <p className="text-xs text-muted-foreground">{dayDate(day)}</p>
        {day.featuredCount > 0 && (
          <p className="text-xs text-muted-foreground max-[56.25rem]:ml-auto">
            <a
              href="#destacadas"
              className="inline-flex min-h-6 items-center rounded-sm underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {day.featuredCount} más en Destacadas
            </a>
          </p>
        )}
      </div>
      <Stagger key={listKey(day.units)} each as="ul" className="grid grid-cols-1 content-start gap-x-4 gap-y-1 sm:grid-cols-2">
        {day.units.map((unit) =>
          unit.kind === "apps" ? (
            <AppsGroup key={unit.id} unit={unit} now={now} />
          ) : (
            <AlertRow key={unit.id} unit={unit} now={now} />
          ),
        )}
      </Stagger>
    </section>
  ));
}
