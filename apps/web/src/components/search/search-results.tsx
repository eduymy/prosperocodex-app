import { AlertTriangle, ExternalLink, Filter, PlayCircle, X } from "lucide-react";
import Link from "next/link";
import { AppImage } from "@/components/app-image";
import { Stagger, StaggerItem } from "@/components/motion/reveal";
import { SourceIcon, sourceBarClass } from "@/components/search/source-icon";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { youtubeVideoId } from "@/lib/alerts-layout";
import { formatDate } from "@/lib/format";
import {
  firmwareRangeLabel,
  formatTimestamp,
  highlightParts,
  sourceKindLabel,
  type AppliedFilter,
  type SearchOrder,
  type SearchResponse,
  type SearchResult,
} from "@/lib/search";
import { groupResults, type ResultGroup } from "@/lib/search-groups";
import { clearFiltersHref, githubRepoOf, onlyHref, removeFilterHref, type SearchHrefInput } from "@/lib/search-url";
import { cn } from "@/lib/utils";

function Snippet({ text, q, className }: { text: string; q: string; className?: string }) {
  return (
    <p className={cn("text-sm leading-relaxed", className)}>
      {highlightParts(text, q).map((part, i) =>
        part.match ? (
          <mark key={i} className="rounded-sm bg-warning px-0.5 text-warning-foreground">
            {part.text}
          </mark>
        ) : (
          part.text
        ),
      )}
    </p>
  );
}

/** SPEC008 / RF6 — "Vídeo · 12:34" mark; links to the video at that second (rebuilt on the server). */
function TimestampMark({ fragment }: { fragment: SearchResult }) {
  if (fragment.start_seconds === null) return null;
  const time = formatTimestamp(fragment.start_seconds);
  const label = (
    <>
      <PlayCircle aria-hidden className="size-3.5" />
      Vídeo · {time}
    </>
  );
  // min-h-6: WCAG 2.5.8 (target size 24 px) for a stand-alone link.
  const base = "inline-flex min-h-6 w-fit items-center gap-1 rounded-sm text-xs font-semibold";
  if (!fragment.url_at) return <span className={cn(base, "text-muted-foreground")}>{label}</span>;
  return (
    <a
      href={fragment.url_at}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(base, "underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring")}
    >
      {label}
      <span className="sr-only">(abre el vídeo en el minuto {time}, en otra pestaña)</span>
    </a>
  );
}

/** Same-size text links of a card ("Solo este repo"); `min-h-6` is the WCAG 2.5.8 target size. */
const CARD_LINK =
  "inline-flex min-h-6 w-fit items-center gap-1 rounded-sm text-xs font-medium underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** SPEC015 / D3 — The other matching releases of the repo, folded in a native `<details>`. */
function OlderReleases({ releases }: { releases: NonNullable<ResultGroup["older_releases"]> }) {
  return (
    <details className="clear-right mt-2 rounded-lg border border-border px-3 py-2 text-sm">
      <summary className="min-h-6 cursor-pointer rounded-sm text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {releases.length === 1 ? "1 release anterior" : `${releases.length} releases anteriores`}
      </summary>
      <ul aria-label="Releases anteriores del repositorio" className="mt-2 flex flex-col gap-2">
        {releases.map((r) => (
          <li key={r.url} className="flex flex-col gap-0.5">
            <a
              href={r.url}
              target="_blank"
              rel="noopener noreferrer"
              className="w-fit rounded-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="break-words">{r.title}</span>
              <ExternalLink aria-hidden className="ml-1.5 inline size-3.5 align-[-0.15em]" />
              <span className="sr-only">(fuente externa, se abre en otra pestaña)</span>
            </a>
            <p className="text-xs text-muted-foreground">
              Publicada <time dateTime={r.published_at}>{formatDate(r.published_at)}</time> · Firmware:{" "}
              {firmwareRangeLabel(r.firmware_min, r.firmware_max)}
            </p>
          </li>
        ))}
      </ul>
    </details>
  );
}

function ResultItem({
  group,
  q,
  href,
  activeRepo,
  activeChannel,
}: {
  group: ResultGroup;
  q: string;
  href: SearchHrefInput;
  activeRepo: string | null;
  activeChannel: string | null;
}) {
  const result = group.best;
  const rest = group.fragments.slice(1);
  const videoId = result.source_kind === "youtube" ? youtubeVideoId(result.source_url) : null;
  const kindLabel = sourceKindLabel(result.source_kind);
  const isTranscript = result.source_kind === "youtube_transcript";
  const repo = result.source_kind === "github" ? githubRepoOf(result.source_url) : null;
  const showOnlyRepo = repo !== null && repo.toLowerCase() !== activeRepo?.toLowerCase();
  const isYoutube = result.source_kind === "youtube" || isTranscript;
  const channel = isYoutube ? (result.channel_id ?? null) : null;
  const showOnlyChannel = channel !== null && channel !== activeChannel;
  // The transcript card has no thumbnail: it would repeat the one of the video card and leave a gap above the fragments.
  return (
    <StaggerItem as="li">
      <Card size="sm" className={cn("gap-2 border-l-4", sourceBarClass(result.source_kind))}>
        <article className="flex gap-3 px-(--card-spacing)">
          <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted">
            <SourceIcon kind={result.source_kind} />
          </span>
          <div className="min-w-0 flex-1">
            {/* The thumbnail floats right so the title, badges and snippet flow beside it (no vertical gap). */}
            {videoId && (
              <AppImage
                name={result.title}
                category="video"
                alert
                url={result.source_url}
                alt={`Miniatura del vídeo «${result.title}»`}
                aspect="16 / 9"
                compact
                className="float-right mb-2 ml-3 w-24 rounded-md sm:w-36"
              />
            )}
            <h3 className="text-base font-semibold">
              <a
                href={result.source_url}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-sm underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {/* Inline (not inline-flex) so the title wraps beside the floated thumbnail. */}
                <span className="break-words">{result.title}</span>
                <ExternalLink aria-hidden className="ml-1.5 inline size-3.5 align-[-0.15em]" />
                <span className="sr-only">(fuente externa, se abre en otra pestaña)</span>
              </a>
            </h3>
            <ul aria-label="Etiquetas de la fuente" className="mt-2 flex flex-wrap items-center gap-2">
              <li>
                <Badge variant="outline">{kindLabel}</Badge>
              </li>
              <li>
                <StatusBadge kind="validity" status={result.status} />
              </li>
              {!group.firmwareMatch && (
                <li>
                  <Badge className="bg-warning text-warning-foreground">
                    <AlertTriangle aria-hidden />
                    Otro firmware
                  </Badge>
                </li>
              )}
            </ul>
            {isTranscript ? (
              <div className="clear-right mt-2 flex flex-col gap-1.5">
                <p className="text-xs font-medium text-muted-foreground">
                  {group.fragments.length === 1
                    ? "Fragmento de la transcripción"
                    : `${group.fragments.length} fragmentos de la transcripción`}
                </p>
                <ul aria-label="Fragmentos de la transcripción" className="flex flex-col gap-2 border-l border-border pl-3">
                  {group.fragments.map((f, i) => (
                    <li key={i} className="flex flex-col gap-1">
                      <TimestampMark fragment={f} />
                      <Snippet text={f.snippet} q={q} />
                      {(!f.firmware_match ||
                        f.firmware_min !== result.firmware_min ||
                        f.firmware_max !== result.firmware_max) && (
                        <p className="text-xs text-muted-foreground">
                          Firmware de este fragmento: {firmwareRangeLabel(f.firmware_min, f.firmware_max)}
                          {!f.firmware_match && " (otro firmware)"}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <Snippet text={result.snippet} q={q} className="mt-2" />
            )}
            {!isTranscript && rest.length > 0 && (
              <div className="clear-right mt-2 flex flex-col gap-1.5">
                <p className="text-xs font-medium text-muted-foreground">
                  {rest.length === 1 ? "Otro fragmento del mismo documento" : `Otros ${rest.length} fragmentos del mismo documento`}
                </p>
                <ul aria-label="Otros fragmentos de este documento" className="flex flex-col gap-2 border-l border-border pl-3">
                  {rest.map((f, i) => (
                    <li key={i} className="flex flex-col gap-1">
                      <Snippet text={f.snippet} q={q} />
                      {(!f.firmware_match ||
                        f.firmware_min !== result.firmware_min ||
                        f.firmware_max !== result.firmware_max) && (
                        <p className="text-xs text-muted-foreground">
                          Firmware de este fragmento: {firmwareRangeLabel(f.firmware_min, f.firmware_max)}
                          {!f.firmware_match && " (otro firmware)"}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <dl className="clear-right mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <dt className="font-medium">Publicado</dt>
              <dd>
                <time dateTime={result.published_at}>{formatDate(result.published_at)}</time>
              </dd>
              <dt className="font-medium">Verificado</dt>
              <dd>
                <time dateTime={result.last_verified_at}>{formatDate(result.last_verified_at)}</time>
              </dd>
              <dt className="font-medium">Firmware</dt>
              <dd>
                {firmwareRangeLabel(result.firmware_min, result.firmware_max)}
                {result.firmware_source === "llm" && (
                  <Badge variant="secondary" className="ml-2 align-middle">
                    Estimado por IA
                  </Badge>
                )}
              </dd>
            </dl>
            {group.older_releases && group.older_releases.length > 0 && <OlderReleases releases={group.older_releases} />}
            {showOnlyRepo && (
              <p className="clear-right mt-2">
                <Link href={onlyHref(href, { type: "repo", value: repo })} className={CARD_LINK}>
                  <Filter aria-hidden className="size-3.5" />
                  Solo este repo
                  <span className="sr-only"> ({repo})</span>
                </Link>
              </p>
            )}
            {showOnlyChannel && (
              <p className="clear-right mt-2">
                <Link href={onlyHref(href, { type: "canal", value: channel })} className={CARD_LINK}>
                  <Filter aria-hidden className="size-3.5" />
                  Solo este canal
                  <span className="sr-only"> ({channel})</span>
                </Link>
              </p>
            )}
          </div>
        </article>
      </Card>
    </StaggerItem>
  );
}

/** SPEC015 / RF2 — Active filters as text chips, each one a link that removes only that pair. */
function FilterChips({ href, applied }: { href: SearchHrefInput; applied: AppliedFilter[] }) {
  if (applied.length === 0) return null;
  return (
    <nav aria-label="Filtros activos" className="flex flex-wrap items-center gap-2">
      <span className="text-sm font-medium">Filtros activos:</span>
      <ul className="flex flex-wrap items-center gap-2">
        {applied.map((f) => (
          <li key={`${f.type}=${f.value}`}>
            <Link
              href={removeFilterHref(href, f)}
              className="inline-flex min-h-6 items-center gap-1 rounded-4xl border border-border bg-secondary px-2.5 py-0.5 text-xs font-medium text-secondary-foreground outline-none hover:bg-secondary/80 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              <span className="break-all">{f.label}</span>
              <X aria-hidden className="size-3" />
              <span className="sr-only">: quitar este filtro</span>
            </Link>
          </li>
        ))}
      </ul>
      <Link href={clearFiltersHref(href)} className={cn(CARD_LINK, "text-sm")}>
        Quitar todos
      </Link>
    </nav>
  );
}

/** SPEC007 / RF7, SPEC015 — Warnings above the results (rule 2), filter chips and one cited card per result. */
export function SearchResults({
  response,
  order = "relevancia",
  applied = [],
  filterWarnings = [],
  fw,
}: {
  response: SearchResponse;
  order?: SearchOrder;
  applied?: AppliedFilter[];
  /** Messages about ignored filter values (they never break the page). */
  filterWarnings?: string[];
  /** Firmware as typed in the URL, to keep it in the chip links. */
  fw?: string;
}) {
  const { results, warnings, query, firmware } = response;
  const groups = groupResults(results, { order });
  const href: SearchHrefInput = { q: query, fw, order, applied };
  const activeRepo = applied.find((f) => f.type === "repo")?.value ?? null;
  const activeChannel = applied.find((f) => f.type === "canal")?.value ?? null;
  return (
    <div className="flex flex-col gap-4">
      <FilterChips href={href} applied={applied} />
      {filterWarnings.length > 0 && (
        <ul aria-label="Filtros ignorados" role="list" className="flex flex-col gap-1 text-sm text-muted-foreground">
          {filterWarnings.map((w) => (
            <li key={w} className="flex items-start gap-2">
              <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
              {w}
            </li>
          ))}
        </ul>
      )}
      {warnings.length > 0 && (
        <ul aria-label="Avisos sobre los resultados" role="list" className="flex flex-col gap-2">
          {warnings.map((w) => (
            <li
              key={w.kind}
              className="flex items-start gap-2 rounded-lg bg-warning px-3 py-2 text-sm text-warning-foreground"
            >
              <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
              {w.message}
            </li>
          ))}
        </ul>
      )}
      {results.length > 0 ? (
        <>
          <h2 className="text-lg font-semibold">
            {groups.length} {groups.length === 1 ? "resultado" : "resultados"} para «{query}»
            {firmware && ` en el firmware ${firmware}`}
          </h2>
          <Stagger as="ul" interval={0.05} aria-label="Resultados de la búsqueda" className="flex flex-col gap-3">
            {groups.map((g) => (
              <ResultItem key={g.key} group={g} q={query} href={href} activeRepo={activeRepo} activeChannel={activeChannel} />
            ))}
          </Stagger>
        </>
      ) : (
        <div className="flex flex-col gap-2" role="status">
          <h2 className="text-lg font-semibold">Sin resultados para «{query}»</h2>
          <p className="text-sm text-muted-foreground">No hay ninguna fuente indexada que encaje. Prueba a:</p>
          <ul className="list-inside list-disc text-sm text-muted-foreground">
            {applied.length > 0 && <li>quitar los filtros activos (hay {applied.length});</li>}
            {firmware && <li>quitar el firmware ({firmware}) para ver fuentes de cualquier versión;</li>}
            <li>usar otras palabras o menos palabras;</li>
            <li>buscar el nombre de la herramienta o del repo en vez de una frase.</li>
          </ul>
        </div>
      )}
    </div>
  );
}
