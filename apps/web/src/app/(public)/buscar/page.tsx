import type { Metadata } from "next";
import { io } from "next/cache";
import { Suspense } from "react";
import {
  SearchForm,
  type SearchFormFilters,
} from "@/components/search/search-form";
import { RadarAnswer } from "@/components/search/radar-answer";
import { RecentSearches } from "@/components/search/recent-searches";
import { RememberSearch } from "@/components/search/remember-search";
import { SearchLive } from "@/components/search/search-live";
import { SearchResults } from "@/components/search/search-results";
import { SiteHeader } from "@/components/site-header";
import { nameChannelFilters } from "@/lib/channel-names";
import { getChannelNames } from "@/lib/get-channel-names";
import { getLatestFirmware } from "@/lib/get-radar";
import { readFirmwareInput } from "@/lib/firmware-input";
import { getSearchData } from "@/lib/get-search";
import {
  buildSearchResponse,
  parseSearchFilters,
  parseSearchParams,
  type ParsedSearchFilters,
} from "@/lib/search";
import { canonicalFirmware, planFirmware } from "@/lib/search-firmware";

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
  // The console code is shown as what was understood ("14.20"); anything else, as typed.
  const fw = readFirmwareInput(first(params.fw) ?? "");
  const sinfw = first(params.sinfw);
  const parsed = parseSearchParams(q, fw);
  // No query yet: explain, do not complain.
  if (q.trim() === "") {
    return (
      <SearchLive
        controls={{ q: "", fw, order: "relevancia", since: "", sources: [], onlyActive: false }}
        form={<SearchForm idPrefix="buscar" fw={fw} withFirmware autoFocus />}
      >
        <p className="text-sm text-muted-foreground">
          Escribe una herramienta, un exploit o un firmware. Cada resultado cita
          su fuente con enlace y fecha, y avisa si la fuente es antigua o de
          otro firmware. Solo se buscan homebrew, exploits públicos y
          documentación.
        </p>
        <RecentSearches fieldId="buscar-q" />
      </SearchLive>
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
  // The form is never remounted (focus, open filters and unsent text survive): `SearchLive` keeps its
  // controls in step with these values.
  const controls = (query: string) => ({
    q: query,
    fw,
    order: filters.filters.order,
    since: filters.filters.since ?? "",
    sources: filters.filters.sources,
    onlyActive: filters.filters.statuses.length === 1,
  });

  if (!parsed.ok) {
    return (
      <SearchLive
        controls={controls(q)}
        form={
          <SearchForm
            idPrefix="buscar"
            q={q}
            fw={fw}
            sinfw={canonicalFirmware(sinfw)}
            withFirmware
            error={parsed.error}
            filters={formFilters(filters)}
          />
        }
      />
    );
  }

  // SPEC009 / D2: the firmware chosen in the form, else the one written in the question.
  const plan = planFirmware({
    q: parsed.value.q,
    fw,
    sinfw,
    latest: fw.trim() === "" ? await getLatestFirmware() : null,
  });
  const searchParamsWithFirmware =
    plan.detected === null ? parsed.value : { ...parsed.value, fw: Number(plan.detected) };
  const [data, channelNames] = await Promise.all([
    getSearchData(searchParamsWithFirmware, filters),
    getChannelNames(),
  ]);

  return (
    <SearchLive
      controls={controls(parsed.value.q)}
      form={
        <SearchForm
          idPrefix="buscar"
          q={parsed.value.q}
          fw={fw}
          sinfw={plan.discarded}
          withFirmware
          filters={formFilters(filters)}
        />
      }
    >
      {data.ok ? (
        <>
          {/* SPEC034 / RF1: only searches that got an answer, with or without results. */}
          <RememberSearch q={parsed.value.q} fw={canonicalFirmware(fw) ?? ""} />
          <SearchResults
            order={filters.filters.order}
            applied={nameChannelFilters(data.applied, channelNames)}
            filterWarnings={data.warnings}
            fw={fw}
            sinfw={plan.discarded}
            detectedFirmware={plan.detected}
            firmwareSuggestions={plan.suggestions}
            radar={plan.firmware && <RadarAnswer firmware={plan.firmware} query={data.corrected ?? parsed.value.q} />}
            response={buildSearchResponse({
              params: searchParamsWithFirmware,
              rows: data.rows,
              corrected: data.corrected,
              staleDays: data.staleDays,
              now,
              channelNames,
            })}
          />
        </>
      ) : (
        <p data-results-heading tabIndex={-1} className="text-sm text-muted-foreground">
          La búsqueda no está disponible ahora mismo. Inténtalo de nuevo en unos
          minutos.
        </p>
      )}
    </SearchLive>
  );
}

/**
 * SPEC009 / RF7 — What the prerendered page holds while the search streams in, and all there is without
 * JavaScript (the streamed part needs a script to appear). With JavaScript the form is `invisible`: it
 * only reserves its space, so nothing typed in it can be lost when the real one replaces it. Without it,
 * the `<noscript>` style shows the form, which is a plain GET.
 */
function SearchFallback() {
  return (
    <div className="flex flex-col gap-4">
      <div className="relative">
        <p className="search-loading absolute inset-x-0 top-0 text-sm text-muted-foreground">Cargando el buscador…</p>
        <div className="search-static invisible">
          <SearchForm idPrefix="buscar-estatico" withFirmware />
        </div>
      </div>
      <noscript>
        <style>{".search-static{visibility:visible}.search-loading{display:none}"}</style>
        <p className="text-sm text-muted-foreground">
          Puedes enviar la búsqueda, pero para ver los resultados hay que activar JavaScript.
        </p>
      </noscript>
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
        className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-3 px-4 py-3 focus:outline-none sm:gap-6 sm:px-8 sm:py-8"
      >
        <header>
          <h1 className="font-display text-2xl font-bold sm:text-3xl">Buscar en las fuentes</h1>
          <p className="text-muted-foreground max-sm:sr-only">
            README, releases y vídeos de la scene de PS5, ordenados por
            relevancia y vigencia.
          </p>
        </header>
        <Suspense fallback={<SearchFallback />}>
          <SearchBlock searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}
