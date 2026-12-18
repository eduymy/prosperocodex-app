import { BellRing, CalendarCheck, Filter, TrendingUp } from "lucide-react";
import type { ComponentType } from "react";

const FEATURES: { icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>; title: string; text: string }[] = [
  {
    icon: CalendarCheck,
    title: "Fuentes con fecha y enlace",
    text: "Cada resultado, alerta y dato cita su fuente original y cuándo se publicó o se verificó. Si es antigua, te avisamos.",
  },
  {
    icon: Filter,
    title: "Filtro por firmware",
    text: "Indica tu versión y solo ves lo que vale para ella: la matriz la verifica una persona, nunca se da por supuesta.",
  },
  {
    icon: TrendingUp,
    title: "Ranking por actividad",
    text: "Las apps se ordenan por lo que se mueve ahora (estrellas, commits y releases), no por popularidad histórica.",
  },
  {
    icon: BellRing,
    title: "Alertas en vivo",
    text: "Releases, parches y vídeos nuevos de la scene de PS5, ordenados por importancia y antigüedad.",
  },
];

/**
 * "Qué ofrece Prospero Codex". SPEC013 / D6: a future usage guide (separate spec) will link from the
 * empty slot at the end of this section; nothing is shown until it exists.
 */
export function Features() {
  return (
    <section aria-labelledby="que-ofrece" className="flex flex-col gap-4">
      <h2 id="que-ofrece" className="text-xl font-semibold">
        Qué ofrece Prospero Codex
      </h2>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {FEATURES.map(({ icon: Icon, title, text }) => (
          <li key={title} className="flex flex-col gap-2">
            <span aria-hidden className="flex size-9 items-center justify-center rounded-lg bg-muted">
              <Icon aria-hidden className="size-5" />
            </span>
            <h3 className="font-medium">{title}</h3>
            <p className="text-sm text-muted-foreground">{text}</p>
          </li>
        ))}
      </ul>
      {/* Slot for the usage guide link (SPEC013 / D6, future spec). */}
    </section>
  );
}
