import { ArrowRight, ChevronDown } from "lucide-react";
import { formatRelative } from "@/lib/ranking";
import { formatRange, statusMessage, type Radar, type Unsupported } from "@/lib/radar";
import { buildMatrix } from "@/lib/radar-matrix";
import { cn } from "@/lib/utils";
import { CategoryList } from "./category-list";
import { chevronClass, summaryClass } from "./disclosure";
import { FirmwareMatrix } from "./firmware-matrix";
import { MatrixTable } from "./matrix-table";
import { RadarCard } from "./radar-card";
import { textLinkClass } from "./radar-row";
import { UnsupportedTools } from "./unsupported-tools";

type Props = { radar: Radar; unsupported: Unsupported; now: Date };

/** Full radar for one version (SPEC004 / RF6, SPEC028 / D8): matrix, verified by category and unverified signals. */
export function RadarResult({ radar, unsupported, now }: Props) {
  const message = statusMessage(radar);
  const matrix = buildMatrix(radar);
  return (
    <div className="flex flex-col gap-6">
      {message && (
        <p role="status" className="rounded-lg border p-3 text-sm">
          {message}
        </p>
      )}

      {(radar.groups.length > 0 || unsupported.total > 0) && (
        <section aria-labelledby="verified" className="flex flex-col gap-3">
          <h2 id="verified" className="text-lg font-semibold">
            {radar.groups.length > 0 ? "Verificado" : "Matriz verificada"}
          </h2>
          {radar.groups.length > 0 && (
            <CategoryList
              groups={radar.groups}
              renderRow={(entry) => <RadarCard key={entry.id} entry={entry} staleAfterDays={radar.staleAfterDays} />}
            />
          )}
          <UnsupportedTools fw={radar.fw} unsupported={unsupported} />
        </section>
      )}

      {radar.signals.length > 0 && (
        <section
          aria-labelledby="signals"
          className="flex flex-col gap-2 rounded-lg border border-dashed border-warning-foreground p-4"
        >
          <h2 id="signals" className="text-lg font-semibold">
            Pendiente de revisar
          </h2>
          <p className="text-sm text-muted-foreground">
            Detectado automáticamente, sin verificar: releases posteriores a la última verificación que
            declaran otro rango de firmware.
          </p>
          <ul className="flex flex-col gap-1 text-sm leading-6">
            {radar.signals.map((s) => (
              <li key={s.source_url}>
                <a href={s.source_url} className={textLinkClass}>
                  {s.repo} {s.title}
                </a>{" "}
                <span className="text-muted-foreground">
                  · {formatRelative(s.published_at, now)}
                  {` · declara ${formatRange(s.firmware_min, s.firmware_max)}`}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {/* Folded and after the lists: one row per tool, it is by far the longest part of the page. */}
      {matrix && (
        <section aria-labelledby="matrix" className="rounded-2xl border">
          <details className="group rounded-[inherit]">
            <summary className={cn(summaryClass, "flex min-h-12 items-center justify-between gap-3 px-3 py-2 sm:px-4")}>
              <div className="min-w-0">
                <h2 id="matrix" className="text-lg font-semibold">
                  Matriz visual
                </h2>
                <p className="text-sm text-muted-foreground">
                  El rango de firmware de {matrix.rows.length === 1 ? "la herramienta verificada" : `las ${matrix.rows.length} herramientas verificadas`}, en barras o en tabla.
                </p>
              </div>
              <ChevronDown aria-hidden className={chevronClass} />
            </summary>
            <div className="flex flex-col gap-3 border-t px-3 py-3 sm:px-4">
              <p className="text-sm text-muted-foreground">
                Cada barra va del firmware mínimo al máximo verificado. Si un rango es «hasta» una versión, la
                barra empieza al principio del eje.
              </p>
              <ul aria-label="Leyenda de la matriz" className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                <li className="inline-flex items-center gap-1.5">
                  <span aria-hidden className="h-3 w-5 shrink-0 rounded-sm bg-success-foreground" />
                  Funciona (barra sólida)
                </li>
                <li className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden
                    className="h-3 w-5 shrink-0 rounded-sm border-2 border-warning-foreground bg-[repeating-linear-gradient(45deg,var(--warning-foreground)_0_2px,transparent_2px_5px)]"
                  />
                  Por confirmar (barra rayada)
                </li>
                <li className="inline-flex items-center gap-1.5">
                  <ArrowRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                  Punta de flecha: en adelante
                </li>
                <li className="inline-flex items-center gap-1.5">
                  <span aria-hidden className="h-4 shrink-0 border-l-2 border-dashed border-foreground" />
                  Línea discontinua: {matrix.fwLabel}
                </li>
              </ul>
              <FirmwareMatrix data={matrix} />
              <details className="group/table rounded-lg border">
                <summary className={cn(summaryClass, "flex min-h-11 items-center justify-between gap-3 px-3 py-2 text-sm font-medium")}>
                  Ver la matriz como tabla
                  <ChevronDown aria-hidden className="size-5 shrink-0 group-open/table:rotate-180" />
                </summary>
                <div className="border-t px-3 py-2 text-sm">
                  <MatrixTable data={matrix} staleAfterDays={radar.staleAfterDays} />
                </div>
              </details>
            </div>
          </details>
        </section>
      )}
    </div>
  );
}
