import { AlertTriangle, Cpu, ExternalLink, Filter, Info, PlayCircle, X } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { AppImage } from "@/components/app-image";
import { Stagger, StaggerItem } from "@/components/motion/reveal";
import { SourceIcon, sourceBarClass } from "@/components/search/source-icon";
import { StatusBadge, TONE_CLASSES } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { youtubeVideoId } from "@/lib/alerts-layout";
import { channelCredit } from "@/lib/channel-names";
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
  type SearchWarning,
} from "@/lib/search";
import { fragmentNotes, snippetWithoutTitle } from "@/lib/search-fragment-note";
import { groupResults, isVideoKind, type ResultGroup } from "@/lib/search-groups";
import { clearFiltersHref, githubRepoOf, onlyHref, removeFilterHref, searchHref, type SearchHrefInput } from "@/lib/search-url";
import { cn } from "@/lib/utils";

/** SPEC025 — The results heading receives the focus after a link changes the search. */
const HEADING = "rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

function Snippet({ text, q, className }: { text: string; q: string; className?: string }) {
  // A fragment that was only images or badges has nothing to show; the card still cites its source.
  if (text === "") return null;
  return (
    <p className={cn("text-sm leading-relaxed wrap-anywhere", className)}>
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

/** A fragment of a card, with what differs from the card's own dates, status and firmware. */
function Fragment({ fragment, card, q, className }: { fragment: SearchResult; card: SearchResult; q: string; className?: string }) {
  const notes = fragmentNotes(fragment, card);
  const text = fragment.source_kind === "youtube_transcript" ? fragment.snippet : snippetWithoutTitle(fragment.snippet, fragment.title);
  if (!text && notes.length === 0 && fragment.start_seconds === null) return null;
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <TimestampMark fragment={fragment} />
      {text && <Snippet text={text} q={q} />}
      {notes.map((note) => (
        <p key={note} className="text-xs text-muted-foreground">
          {note}
        </p>
      ))}
    </div>
  );
}

function FragmentList({
  title,
  label,
  fragments,
  card,
  q,
}: {
  /** Visible heading; null when the card's badge already says it. */
  title: string | null;
  label: string;
  fragments: SearchResult[];
  card: SearchResult;
  q: string;
}) {
  return (
    <div className="clear-right mt-2 flex flex-col gap-1.5">
      {title && <p className="text-xs font-medium text-muted-foreground">{title}</p>}
      <ul aria-label={label} className="flex flex-col gap-2 border-l border-border pl-3">
        {fragments.map((f, i) => (
          <li key={i}>
            <Fragment fragment={f} card={card} q={q} />
          </li>
        ))}
      </ul>
    </div>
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
  // SPEC009 / D4: a video card may hold its description, its transcript fragments or both.
  const transcript = group.fragments.filter((f) => f.source_kind === "youtube_transcript");
  const [main, ...rest] = group.fragments.filter((f) => f.source_kind !== "youtube_transcript");
  const isYoutube = isVideoKind(result.source_kind);
  const videoId = isYoutube ? youtubeVideoId(result.source_url) : null;
  const kindLabel = main && transcript.length > 0 ? "YouTube · vídeo y transcripción" : sourceKindLabel(result.source_kind);
  const repo = result.source_kind === "github" ? githubRepoOf(result.source_url) : null;
  const showOnlyRepo = repo !== null && repo.toLowerCase() !== activeRepo?.toLowerCase();
  // SPEC009 / RF10: whoever made the video gets the credit.
  const channel = isYoutube ? channelCredit(group.fragments) : null;
  const showOnlyChannel = channel !== null && channel.id !== activeChannel;
  return (
    <StaggerItem as="li">
      <Card size="sm" className={cn("gap-2 border-l-4", sourceBarClass(result.source_kind))}>
        <article className="flex gap-3 px-(--card-spacing)">
          <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted max-sm:hidden">
            <SourceIcon kind={result.source_kind} />
          </span>
          <div className="@container min-w-0 flex-1">
            {/* The thumbnail floats right so the title, badges and snippet flow beside it (no vertical gap). */}
            {videoId && (
              <AppImage
                name={result.title}
                category="video"
                alert
                icon="circle-play"
                url={result.source_url}
                alt={`Miniatura del vídeo «${result.title}»`}
                aspect="16 / 9"
                compact
                // Not floated when the column is narrow for the text size (phones with large text).
                className="float-right mb-2 ml-3 w-24 rounded-md sm:w-36 @max-[14rem]:float-none @max-[14rem]:ml-0"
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
            {/* SPEC009 / RF10: the credit is a byline under the title, not one tag among others. Inline text, so a
                long name wraps like a sentence. */}
            {channel && (
              <p className="mt-1.5 text-sm leading-6 wrap-anywhere">
                <span className="text-muted-foreground">Canal:</span>{" "}
                <a
                  href={channel.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-sm py-0.5 font-semibold underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {channel.name}
                  <ExternalLink aria-hidden className="ml-1.5 inline size-3.5 align-[-0.15em]" />
                  <span className="sr-only">(canal de YouTube, se abre en otra pestaña)</span>
                </a>
              </p>
            )}
            <ul aria-label="Etiquetas de la fuente" className="mt-2 flex flex-wrap items-center gap-2">
              <li>
                <Badge variant="outline" className="h-auto max-w-full shrink whitespace-normal">{kindLabel}</Badge>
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
            {main && <Fragment fragment={main} card={result} q={q} className="mt-2" />}
            {rest.length > 0 && (
              <FragmentList
                title={rest.length === 1 ? "Otro fragmento del mismo documento" : `Otros ${rest.length} fragmentos del mismo documento`}
                label="Otros fragmentos de este documento"
                fragments={rest}
                card={result}
                q={q}
              />
            )}
            {transcript.length > 0 && (
              <FragmentList
                title={transcript.length > 1 ? `${transcript.length} fragmentos de la transcripción` : main ? "Fragmento de la transcripción" : null}
                label="Fragmentos de la transcripción"
                fragments={transcript}
                card={result}
                q={q}
              />
            )}
            <dl className="clear-right mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <div className="flex gap-1.5">
                <dt className="font-medium">Publicado</dt>
                <dd>
                  <time dateTime={result.published_at}>{formatDate(result.published_at)}</time>
                </dd>
              </div>
              <div className="flex gap-1.5">
                <dt className="font-medium">Verificado</dt>
                <dd>
                  <time dateTime={result.last_verified_at}>{formatDate(result.last_verified_at)}</time>
                </dd>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <dt className="font-medium">Firmware</dt>
                <dd>{firmwareRangeLabel(result.firmware_min, result.firmware_max)}</dd>
                {result.firmware_source === "llm" && (
                  <dd>
                    <Badge variant="secondary">Estimado por IA</Badge>
                  </dd>
                )}
              </div>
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
                <Link href={onlyHref(href, { type: "canal", value: channel.id })} className={cn(CARD_LINK, "max-w-full")}>
                  <Filter aria-hidden className="size-3.5 shrink-0" />
                  <span className="min-w-0 wrap-anywhere">{channel.onlyLabel}</span>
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
          <li key={`${f.type}=${f.value}`} className="max-w-full min-w-0">
            <Link
              href={removeFilterHref(href, f)}
              className="inline-flex min-h-6 items-center gap-1 rounded-4xl border border-border bg-secondary px-2.5 py-0.5 text-xs font-medium text-secondary-foreground outline-none hover:bg-secondary/80 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              <span className="min-w-0 wrap-anywhere">{f.label}</span>
              <X aria-hidden className="size-3 shrink-0" />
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

/**
 * SPEC009 / RF2, D2 — What the page did with the question: the firmware read from it (with the way back)
 * or the versions to pick, and the corrected spelling. One neutral box, so two notes do not pile up.
 */
function SearchNotes({
  href,
  detected,
  suggestions,
  query,
  corrected,
}: {
  href: SearchHrefInput;
  detected: string | null;
  suggestions: readonly string[];
  query: string;
  corrected: string | null;
}) {
  if (!detected && suggestions.length === 0 && corrected === null) return null;
  const row = "flex items-start gap-2";
  const icon = "mt-1 size-4 shrink-0";
  // Links sit on their own line box of 24 px (WCAG 2.5.8).
  const text = "flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 break-words";
  return (
    <div className="flex flex-col gap-1 rounded-lg border border-border bg-muted px-3 py-1.5 text-sm sm:gap-2 sm:py-2">
      {detected && (
        <div className={row}>
          <Cpu aria-hidden className={icon} />
          <p className={text}>
            <span>Buscando para el firmware {detected}, que has escrito en la pregunta.</span>
            <Link href={searchHref({ ...href, sinfw: detected })} className={cn(CARD_LINK, "text-sm")}>
              Buscar sin este firmware
            </Link>
          </p>
        </div>
      )}
      {suggestions.length > 0 && (
        <div className={row}>
          <Cpu aria-hidden className={icon} />
          <div className={text}>
            <p id="firmware-suggestions">¿Buscas para un firmware concreto?</p>
            <ul aria-labelledby="firmware-suggestions" className="flex flex-wrap gap-x-3 gap-y-1">
              {suggestions.map((v) => (
                <li key={v}>
                  <Link href={searchHref({ ...href, fw: v })} className={cn(CARD_LINK, "min-w-6 text-sm")}>
                    <span className="sr-only">Buscar para el firmware </span>
                    {v}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {corrected !== null && (
        <div className={row}>
          <Info aria-hidden className={icon} />
          <p role="status" className="min-w-0 break-words">
            No encontramos alguna palabra de «{query}»: se ha buscado «{corrected}».
          </p>
        </div>
      )}
    </div>
  );
}

const WARNING_LABELS: Record<SearchWarning["kind"], string> = {
  stale: "Fuente antigua",
  other_firmware: "Otro firmware",
  filter: "Filtro ignorado",
};

/** SPEC007 / RF7, SPEC015 — Warnings above the results (rule 2), filter chips and one cited card per result. */
export function SearchResults({
  response,
  order = "relevancia",
  applied = [],
  filterWarnings = [],
  fw,
  sinfw,
  detectedFirmware = null,
  firmwareSuggestions = [],
  radar,
}: {
  response: SearchResponse;
  order?: SearchOrder;
  applied?: AppliedFilter[];
  /** Messages about ignored filter values (they never break the page). */
  filterWarnings?: string[];
  /** Firmware as typed in the URL, to keep it in the chip links. */
  fw?: string;
  /** SPEC009: discarded detected firmware, kept in the links. */
  sinfw?: string | null;
  detectedFirmware?: string | null;
  firmwareSuggestions?: readonly string[];
  /** SPEC009 / D3: what the radar verifies for the firmware, above the results (or their absence). */
  radar?: ReactNode;
}) {
  const { results, warnings, query, firmware, corrected_query } = response;
  // What was really searched: it differs from `query` when a mistyped name was corrected (SPEC009).
  const searched = corrected_query ?? query;
  const groups = groupResults(results, { order });
  const href: SearchHrefInput = { q: query, fw, sinfw, order, applied };
  const activeRepo = applied.find((f) => f.type === "repo")?.value ?? null;
  const activeChannel = applied.find((f) => f.type === "canal")?.value ?? null;
  return (
    <div className="flex flex-col gap-3 sm:gap-4">
      <FilterChips href={href} applied={applied} />
      <SearchNotes
        href={href}
        detected={detectedFirmware}
        suggestions={firmwareSuggestions}
        query={query}
        corrected={corrected_query}
      />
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
      {radar}
      {results.length > 0 ? (
        // The rule above separates the sources from the verified answer.
        <div className={cn("flex flex-col gap-3", radar && "border-t pt-3 sm:pt-4")}>
          <h2 data-results-heading tabIndex={-1} className={cn(HEADING, "text-base font-semibold wrap-anywhere sm:text-lg")}>
            {groups.length} {groups.length === 1 ? "resultado" : "resultados"} para «{searched}»
            {/* On phones the notes and the radar above already name it: keeps the heading on one line. */}
            {firmware && <span className="max-sm:sr-only"> en el firmware {firmware}</span>}
          </h2>
          {warnings.length > 0 && (
            // Colour only in the labelled badge: the message reads as normal text.
            <ul aria-label="Avisos sobre los resultados" role="list" className="flex flex-col gap-2">
              {warnings.map((w) => (
                <li key={w.kind} className="text-sm">
                  <Badge className={cn(TONE_CLASSES.warning, "mr-2 align-middle")}>
                    <AlertTriangle aria-hidden />
                    {WARNING_LABELS[w.kind]}
                  </Badge>
                  {w.message}
                </li>
              ))}
            </ul>
          )}
          {/* A new search remounts the list: a card kept from the previous one would jump (layout shift, RNF4). */}
          <Stagger key={searchHref(href)} as="ul" interval={0.05} aria-label="Resultados de la búsqueda" className="flex flex-col gap-3">
            {groups.map((g) => (
              <ResultItem key={g.key} group={g} q={searched} href={href} activeRepo={activeRepo} activeChannel={activeChannel} />
            ))}
          </Stagger>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <h2 data-results-heading tabIndex={-1} className={cn(HEADING, "text-lg font-semibold wrap-anywhere")}>Sin resultados para «{searched}»</h2>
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
