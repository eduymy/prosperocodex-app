import { ChevronDown } from "lucide-react";
import { formatDate } from "@/lib/format";
import { repoUrl, type Unsupported, type UnsupportedTool } from "@/lib/radar";
import { cn } from "@/lib/utils";
import { chevronClass, summaryClass } from "./disclosure";
import { nameLinkClass, textLinkClass } from "./radar-row";

/** Versions in which the tool works; a `patched` row has none to claim (SPEC028 / D10). */
function Versions({ tool }: { tool: UnsupportedTool }) {
  if (tool.state === "patched") return <p className="text-sm">Sin versiones confirmadas</p>;
  return (
    <p className="text-sm">
      {tool.state === "partial" ? "Por confirmar en" : "Funciona en"}: <span className="font-mono">{tool.rangeLabel}</span>
    </p>
  );
}

/**
 * SPEC028 / D11, RF6 — One folded line with the tools of the matrix that do not reach `fw`; open, by
 * category, with the versions of each one and its source. Renders nothing when there are none.
 */
export function UnsupportedTools({ fw, unsupported }: { fw: string; unsupported: Unsupported }) {
  if (unsupported.total === 0) return null;
  return (
    <details className="group @container rounded-xl border">
      <summary className={cn(summaryClass, "flex min-h-11 items-center justify-between gap-3 px-3 py-2 text-sm text-muted-foreground @2xl:px-4")}>
        <h3 className="min-w-0 font-medium">
          Sin soporte para {fw} ({unsupported.total})
        </h3>
        <ChevronDown aria-hidden className={chevronClass} />
      </summary>
      <div className="flex flex-col gap-4 border-t px-3 py-3 @2xl:px-4">
        <p className="text-sm text-muted-foreground">
          Herramientas de la matriz que nadie ha declarado para {fw}. Cada una, con las versiones en las que sí está
          verificada.
        </p>
        {unsupported.groups.map((group) => (
          <div key={group.kind} className="flex flex-col gap-1">
            <h4 className="text-sm font-medium text-muted-foreground">
              {group.label} ({group.items.length})
            </h4>
            <ul className="flex flex-col divide-y">
              {group.items.map((tool) => (
                <li key={tool.id} className="grid gap-x-4 py-1.5 @2xl:grid-cols-3 @2xl:items-center">
                  <a href={tool.repo_full_name ? repoUrl(tool.repo_full_name) : tool.source_url} className={nameLinkClass}>
                    {tool.name}
                  </a>
                  <Versions tool={tool} />
                  <p className="text-xs leading-6 text-muted-foreground">
                    Verificado el <time dateTime={tool.verified_at}>{formatDate(tool.verified_at)}</time> ·{" "}
                    <a href={tool.source_url} className={textLinkClass}>
                      fuente<span className="sr-only"> del firmware de {tool.name}</span>
                    </a>
                  </p>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </details>
  );
}
