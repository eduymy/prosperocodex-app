import { formatRelative } from "@/lib/ranking";
import { formatRange, statusMessage, type Radar } from "@/lib/radar";
import { RadarCard } from "./radar-card";

type Props = { radar: Radar; now: Date };

/** Full radar for one version (SPEC004 / RF6): groups, patched and unverified signals. */
export function RadarResult({ radar, now }: Props) {
  const message = statusMessage(radar);
  return (
    <div className="flex flex-col gap-6">
      {message && (
        <p role="status" className="rounded border border-neutral-300 p-3 text-sm dark:border-neutral-700">
          {message}
        </p>
      )}

      {radar.groups.map((group) => (
        <section key={group.kind} aria-labelledby={`kind-${group.kind}`} className="flex flex-col gap-2">
          <h2 id={`kind-${group.kind}`} className="text-lg font-semibold">
            {group.label}
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {group.items.map((e) => (
              <RadarCard key={e.id} entry={e} staleAfterDays={radar.staleAfterDays} now={now} />
            ))}
          </ul>
        </section>
      ))}

      {radar.patched.length > 0 && (
        <section aria-labelledby="patched" className="flex flex-col gap-2">
          <h2 id="patched" className="text-lg font-semibold">
            Parcheado
          </h2>
          <p className="text-sm text-neutral-600 dark:text-neutral-300">
            Herramientas que cubrían {radar.fw} pero Sony ya ha bloqueado.
          </p>
          <ul className="grid gap-3 sm:grid-cols-2">
            {radar.patched.map((e) => (
              <RadarCard key={e.id} entry={e} staleAfterDays={radar.staleAfterDays} now={now} />
            ))}
          </ul>
        </section>
      )}

      {radar.signals.length > 0 && (
        <section
          aria-labelledby="signals"
          className="flex flex-col gap-2 rounded border border-dashed border-amber-400 p-4 dark:border-amber-600"
        >
          <h2 id="signals" className="text-lg font-semibold">
            Pendiente de revisar
          </h2>
          <p className="text-sm text-neutral-600 dark:text-neutral-300">
            Detectado automáticamente, sin verificar: releases posteriores a la última verificación que
            declaran otro rango de firmware.
          </p>
          <ul className="flex flex-col gap-1 text-sm">
            {radar.signals.map((s) => (
              <li key={s.source_url}>
                <a href={s.source_url} className="underline underline-offset-2">
                  {s.repo} {s.title}
                </a>{" "}
                <span className="text-neutral-500 dark:text-neutral-400">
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
