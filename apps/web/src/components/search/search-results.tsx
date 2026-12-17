import { AlertTriangle, ExternalLink } from "lucide-react";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { formatDate } from "@/lib/format";
import { firmwareRangeLabel, highlightParts, sourceKindLabel, type SearchResponse, type SearchResult } from "@/lib/search";

function Snippet({ text, q }: { text: string; q: string }) {
  return (
    <p className="text-sm leading-relaxed">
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

function ResultItem({ result, q }: { result: SearchResult; q: string }) {
  return (
    <li>
      <Card size="sm" className="gap-2">
        <article className="flex flex-col gap-2 px-(--card-spacing)">
          <h3 className="text-base font-semibold">
            <a
              href={result.source_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-sm underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {result.title}
              <ExternalLink aria-hidden className="size-3.5 shrink-0" />
              <span className="sr-only">(fuente externa, se abre en otra pestaña)</span>
            </a>
          </h3>
          <ul aria-label="Etiquetas de la fuente" className="flex flex-wrap items-center gap-2">
            <li>
              <Badge variant="outline">{sourceKindLabel(result.source_kind)}</Badge>
            </li>
            <li>
              <StatusBadge kind="validity" status={result.status} />
            </li>
            {!result.firmware_match && (
              <li>
                <Badge className="bg-warning text-warning-foreground">
                  <AlertTriangle aria-hidden />
                  Otro firmware
                </Badge>
              </li>
            )}
          </ul>
          <Snippet text={result.snippet} q={q} />
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs text-muted-foreground">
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
        </article>
      </Card>
    </li>
  );
}

/** SPEC007 / RF7 — Warnings above the results (rule 2) and one cited card per result. */
export function SearchResults({ response }: { response: SearchResponse }) {
  const { results, warnings, query, firmware } = response;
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
            {results.length} {results.length === 1 ? "resultado" : "resultados"} para «{query}»
            {firmware && ` en el firmware ${firmware}`}
          </h2>
          <ul aria-label="Resultados" className="flex flex-col gap-3">
            {results.map((r, i) => (
              <ResultItem key={i} result={r} q={query} />
            ))}
          </ul>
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
