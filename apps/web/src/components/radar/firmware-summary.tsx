import Link from "next/link";
import { StatusBadge } from "@/components/status-badge";
import { firmwarePath, statusMessage, VERIFIED_STATES, type Radar, type Unsupported } from "@/lib/radar";
import { countByState } from "@/lib/radar-matrix";
import { MATRIX_STATUS } from "@/lib/status";
import { CategoryList } from "./category-list";
import { DetectedBlock } from "./detected-block";
import { RadarCard } from "./radar-card";
import { UnsupportedTools } from "./unsupported-tools";

type Props = { radar: Radar; unsupported: Unsupported };

/** SPEC028 / RF2, RF6 — What `/firmware?fw=` says about one version, folded by category. */
export function FirmwareSummary({ radar, unsupported }: Props) {
  const message = statusMessage(radar);
  const counts = countByState(radar);
  const total = radar.groups.reduce((sum, g) => sum + g.items.length, 0);
  const known = radar.status !== "beyond_latest";
  return (
    <section aria-labelledby="resumen" aria-live="polite" className="flex flex-col gap-3">
      <h2 id="resumen" className="text-xl font-semibold">
        {known ? `Con ${radar.fw}: ${total} ${total === 1 ? "herramienta verificada" : "herramientas verificadas"}` : `Con ${radar.fw}`}
      </h2>
      {total > 0 && (
        <ul aria-label={`Herramientas por estado en ${radar.fw}`} className="flex flex-wrap gap-2">
          {VERIFIED_STATES.map((state) => (
            <li key={state}>
              <StatusBadge kind="matrix" status={state} label={`${MATRIX_STATUS[state].label}: ${counts[state]}`} />
            </li>
          ))}
        </ul>
      )}
      {message && <p className="text-sm">{message}</p>}
      {radar.groups.length > 0 && (
        <CategoryList
          groups={radar.groups}
          renderRow={(entry) => (
            <RadarCard key={entry.id} entry={entry} staleAfterDays={radar.staleAfterDays} badgeOnlyToConfirm />
          )}
        />
      )}
      {/* No inner <Suspense>: the whole block streams at once, so nothing below it moves later (CLS). */}
      {known && <DetectedBlock fw={radar.fw} compact />}
      {known && (
        <Link
          href={firmwarePath(radar.fw)}
          className="inline-flex min-h-10 items-center self-start rounded-sm text-sm underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Ver detalle y matriz visual de {radar.fw}
          {radar.signals.length > 0 &&
            ` (${radar.signals.length} ${radar.signals.length === 1 ? "pendiente" : "pendientes"} de revisar)`}{" "}
          →
        </Link>
      )}
      <UnsupportedTools fw={radar.fw} unsupported={unsupported} />
    </section>
  );
}
