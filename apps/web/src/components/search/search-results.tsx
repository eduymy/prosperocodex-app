import { AlertTriangle, ExternalLink, PlayCircle } from "lucide-react";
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
  type SearchResponse,
  type SearchResult,
} from "@/lib/search";
import { groupResults, type ResultGroup } from "@/lib/search-groups";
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

function ResultItem({ group, q }: { group: ResultGroup; q: string }) {
  const result = group.best;
  const rest = group.fragments.slice(1);
  const videoId = result.source_kind === "youtube" ? youtubeVideoId(result.source_url) : null;
  const kindLabel = sourceKindLabel(result.source_kind);
  const isTranscript = result.source_kind === "youtube_transcript";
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
          </div>
        </article>
      </Card>
    </StaggerItem>
  );
}

/** SPEC007 / RF7 — Warnings above the results (rule 2) and one cited card per result. */
export function SearchResults({ response }: { response: SearchResponse }) {
  const { results, warnings, query, firmware } = response;
  const groups = groupResults(results);
  return (
    <div className="flex flex-col gap-4">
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
              <ResultItem key={g.key} group={g} q={query} />
            ))}
          </Stagger>
        </>
      ) : (
        <div className="flex flex-col gap-2" role="status">
          <h2 className="text-lg font-semibold">Sin resultados para «{query}»</h2>
          <p className="text-sm text-muted-foreground">No hay ninguna fuente indexada que encaje. Prueba a:</p>
          <ul className="list-inside list-disc text-sm text-muted-foreground">
            {firmware && <li>quitar el firmware ({firmware}) para ver fuentes de cualquier versión;</li>}
            <li>usar otras palabras o menos palabras;</li>
            <li>buscar el nombre de la herramienta o del repo en vez de una frase.</li>
          </ul>
        </div>
      )}
    </div>
  );
}
