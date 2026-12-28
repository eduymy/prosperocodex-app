import type { Metadata } from "next";
import { io } from "next/cache";
import { Suspense } from "react";
import {
  SearchForm,
  type SearchFormFilters,
} from "@/components/search/search-form";
import { SearchResults } from "@/components/search/search-results";
import { SiteHeader } from "@/components/site-header";
import { getSearchData } from "@/lib/get-search";
import {
  buildSearchResponse,
  parseSearchFilters,
  parseSearchParams,
  type ParsedSearchFilters,
} from "@/lib/search";

export const metadata: Metadata = { title: "Buscar · Prospero Codex" };

type Params = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

const formFilters = ({ filters }: ParsedSearchFilters): SearchFormFilters => ({
  order: filters.order,
  sources: filters.sources,
  since: filters.since,
  onlyActive: filters.statuses.length === 1,
  repo: filters.repo,
  channel: filters.channel,
});

async function SearchBlock({
  searchParams,
}: {
  searchParams: Promise<Params>;
}) {
  const params = await searchParams;
  const q = first(params.q) ?? "";
  const fw = first(params.fw) ?? "";
  const parsed = parseSearchParams(q, fw);
  // No query yet: explain, do not complain.
  if (q.trim() === "") {
    return (
      <div className="flex flex-col gap-4">
        <SearchForm idPrefix="buscar" fw={fw} withFirmware autoFocus />
        <p className="text-sm text-muted-foreground">
          Escribe una herramienta, un exploit o un firmware. Cada resultado cita
          su fuente con enlace y fecha, y avisa si la fuente es antigua o de
          otro firmware. Solo se buscan homebrew, exploits públicos y
          documentación.
        </p>
      </div>
    );
  }

  // Awaiting `searchParams` is not enough to read the clock: with Partial Prefetching it also resolves in
  // runtime prerenders. `io()` keeps what follows out of every prerender.
  await io();
  const now = new Date();
  const filters = parseSearchFilters(
    {
      orden: params.orden,
      fuente: params.fuente,
      desde: params.desde,
      estado: params.estado,
      repo: params.repo,
      canal: params.canal,
    },
    now,
  );
  // Remount the form when the URL changes, so its unchecked/checked state follows the chips and links.
  const formKey = JSON.stringify([q, fw, filters.filters]);

  if (!parsed.ok) {
    return (
      <div className="flex flex-col gap-4">
        <SearchForm
          key={formKey}
          idPrefix="buscar"
          q={q}
          fw={fw}
          withFirmware
          error={parsed.error}
          filters={formFilters(filters)}
        />
      </div>
    );
  }

  const data = await getSearchData(parsed.value, filters);

  return (
    <div className="flex flex-col gap-4">
      <SearchForm
        key={formKey}
        idPrefix="buscar"
        q={parsed.value.q}
        fw={fw}
        withFirmware
        filters={formFilters(filters)}
      />
      {data.ok ? (
        <SearchResults
          order={filters.filters.order}
          applied={data.applied}
          filterWarnings={data.warnings}
          fw={fw}
          response={buildSearchResponse({
            params: parsed.value,
            rows: data.rows,
            degraded: data.degraded,
            staleDays: data.staleDays,
            now,
          })}
        />
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          La búsqueda no está disponible ahora mismo. Inténtalo de nuevo en unos
          minutos.
        </p>
      )}
    </div>
  );
}

/** SPEC007 / RF7 — Public source search: `/buscar?q=…&fw=…`, a native GET form with the URL as state. */
export default function SearchPage({ searchParams }: PageProps<"/buscar">) {
  return (
    <>
      <SiteHeader current="/buscar" />
      <main
        id="contenido"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-8 focus:outline-none sm:px-8"
      >
        <header>
          <h1 className="font-display text-3xl font-bold">Buscar en las fuentes</h1>
          <p className="text-muted-foreground">
            README, releases y vídeos de la scene de PS5, ordenados por
            relevancia y vigencia.
          </p>
        </header>
        <Suspense
          fallback={
            <>
              <p className="text-sm text-muted-foreground">
                Cargando el buscador…
              </p>
              <noscript>
                <p className="text-sm text-muted-foreground">
                  El buscador necesita JavaScript para mostrar el formulario y
                  los resultados.
                </p>
              </noscript>
            </>
          }
        >
          <SearchBlock searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}
