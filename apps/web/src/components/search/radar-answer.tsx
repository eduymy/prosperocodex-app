import { ShieldCheck } from "lucide-react";
import Link from "next/link";
import { textLinkClass } from "@/components/radar/radar-row";
import { StatusBadge } from "@/components/status-badge";
import { formatDate } from "@/lib/format";
import { getRadarData } from "@/lib/get-radar";
import { firmwarePath, normalizeVersion, staleWarning } from "@/lib/radar";
import { buildRadarAnswer } from "@/lib/search-radar";

type Props = {
  /** Effective firmware of the search, chosen or detected, in canonical form ("9.00"). */
  firmware: string;
  /** The question: projects it names go first. */
  query: string;
};

/**
 * SPEC009 / RF3, D3 — What the verified radar says for the firmware of the search, above the results.
 * It paints nothing if the radar fails, so the results are not affected.
 */
export async function RadarAnswer({ firmware, query }: Props) {
  const fw = normalizeVersion(firmware);
  if (fw === null) return null;
  const answer = buildRadarAnswer(fw, query, await getRadarData(fw));
  if (answer === null) return null;
  const { message, items, total, staleAfterDays } = answer;

  return (
    <section aria-labelledby="radar-answer" className="flex min-w-0 flex-col gap-2">
      <h2 id="radar-answer" className="flex items-center gap-2 text-base font-semibold">
        <ShieldCheck aria-hidden className="size-5 shrink-0 text-success-foreground" />
        Radar verificado para {fw}
      </h2>
      {message && <p className="text-sm">{message}</p>}
      {items.length > 0 && (
        // Two columns when there is room. On phones only the first two show (named projects go first), so the
        // sources are not pushed away; the link below opens the rest.
        <div className="@container">
        <ul className="grid gap-px overflow-hidden rounded-lg border bg-border @2xl:grid-cols-2">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex min-w-0 flex-col justify-center bg-background px-3 py-1.5 max-sm:nth-[n+3]:hidden @2xl:last:odd:col-span-2"
            >
              <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium wrap-anywhere">
                {item.name}
                <StatusBadge kind="matrix" status={item.state} />
                {item.stale && <StatusBadge kind="validity" status="warning" label="Desfasada" />}
              </p>
              <p className="min-w-0 text-xs leading-6 text-muted-foreground">
                {item.kind_label} · verificado el <time dateTime={item.verified_at}>{formatDate(item.verified_at)}</time>{" "}
                ·{" "}
                <a href={item.source_url} className={textLinkClass}>
                  fuente<span className="sr-only"> del firmware de {item.name}</span>
                </a>
              </p>
            </li>
          ))}
        </ul>
        </div>
      )}
      {items.some((item) => item.stale) && <p className="text-xs">{staleWarning(staleAfterDays)}</p>}
      <Link
        href={firmwarePath(fw)}
        className="inline-flex min-h-6 w-fit items-center rounded-sm text-sm underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {total === 0
          ? `Ver el radar de ${fw}`
          : total === 1
            ? `Ver el proyecto de ${fw} en el radar`
            : `Ver los ${total} proyectos del radar en ${fw}`}
      </Link>
    </section>
  );
}
