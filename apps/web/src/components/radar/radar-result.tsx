import { Card, CardContent } from "@/components/ui/card";
import { formatRelative } from "@/lib/ranking";
import { formatRange, statusMessage, type Radar } from "@/lib/radar";
import { buildMatrix } from "@/lib/radar-matrix";
import { FirmwareMatrix } from "./firmware-matrix";
import { MatrixTable } from "./matrix-table";
import { RadarCard } from "./radar-card";
import { rowListClass, textLinkClass } from "./radar-row";

type Props = { radar: Radar; now: Date };

/** Full radar for one version (SPEC004 / RF6): groups, patched and unverified signals. */
export function RadarResult({ radar, now }: Props) {
  const message = statusMessage(radar);
  const matrix = buildMatrix(radar);
  return (
    <div className="flex flex-col gap-6">
      {message && (
        <p role="status" className="rounded-lg border p-3 text-sm">
          {message}
        </p>
      )}

      {matrix && (
        <section aria-labelledby="matrix" className="flex flex-col gap-3">
          <h2 id="matrix" className="text-lg font-semibold">
            Matriz visual
          </h2>
          <p className="text-sm text-muted-foreground">
            Cada barra va del firmware mínimo al máximo verificado. La flecha indica «en adelante» y la
            línea discontinua marca {matrix.fwLabel}. Si un rango es «hasta» una versión, la barra
            empieza al principio del eje. Barra sólida: funciona; rayada: parcial; con borde
            discontinuo: parcheado.
          </p>
          <Card>
            <CardContent>
              <FirmwareMatrix data={matrix} />
            </CardContent>
          </Card>
          <details className="rounded-lg border p-3 text-sm [&[open]>summary]:mb-3">
            <summary className="cursor-pointer rounded-sm py-2 font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
              Ver la matriz como tabla
            </summary>
            <MatrixTable data={matrix} staleAfterDays={radar.staleAfterDays} />
          </details>
        </section>
      )}

      {radar.groups.length > 0 && (
        <section aria-labelledby="verified" className="flex flex-col gap-3">
          <h2 id="verified" className="text-lg font-semibold">
            Verificado
          </h2>
          {radar.groups.map((group) => (
            <section key={group.kind} aria-labelledby={`kind-${group.kind}`} className="flex flex-col gap-1.5">
              <h3 id={`kind-${group.kind}`} className="text-sm font-medium">
                {group.label} ({group.items.length})
              </h3>
              <ul className={rowListClass}>
                {group.items.map((e) => (
                  <RadarCard key={e.id} entry={e} staleAfterDays={radar.staleAfterDays} />
                ))}
              </ul>
            </section>
          ))}
        </section>
      )}

      {radar.patched.length > 0 && (
        <section aria-labelledby="patched" className="flex flex-col gap-2">
          <h2 id="patched" className="text-lg font-semibold">
            Parcheado
          </h2>
          <p className="text-sm text-muted-foreground">
            Herramientas que cubrían {radar.fw} pero Sony ya ha bloqueado.
          </p>
          <ul className={rowListClass}>
            {radar.patched.map((e) => (
              <RadarCard key={e.id} entry={e} staleAfterDays={radar.staleAfterDays} />
            ))}
          </ul>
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
    </div>
  );
}
