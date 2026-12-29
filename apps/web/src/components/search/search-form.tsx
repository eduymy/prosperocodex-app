import { ChevronDown, CircleAlert, LoaderCircle, Search, SlidersHorizontal } from "lucide-react";
import { SearchSuggestions } from "@/components/search/search-suggestions";
import { Button } from "@/components/ui/button";
import { CAPSULE, CAPSULE_BUTTON, DIVIDER, SEGMENT, SEGMENT_INPUT, SEGMENT_LABEL } from "@/components/ui/capsule";
import { Label } from "@/components/ui/label";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import {
  MAX_QUERY_LENGTH,
  type SearchOrder,
  type SearchSince,
  type SearchSource,
} from "@/lib/search";

type Props = {
  /** Prefix of the field ids, so the page can hold two forms (header box and results page). */
  idPrefix: string;
  q?: string;
  fw?: string;
  /** SPEC009: discarded detected firmware; travels as a hidden field while `fw` is empty. */
  sinfw?: string | null;
  /** Adds the optional firmware field (the home box only asks for the query). */
  withFirmware?: boolean;
  error?: string | null;
  autoFocus?: boolean;
  /** SPEC015 — Order and filters of the results page (the home box omits them). */
  filters?: SearchFormFilters;
};

export type SearchFormFilters = {
  order: SearchOrder;
  sources: readonly SearchSource[];
  since: SearchSince | null;
  onlyActive: boolean;
  /** Active repo/channel filters travel as hidden fields (they are set from the cards, D6). */
  repo: string | null;
  channel: string | null;
};

const SOURCE_OPTIONS: readonly (readonly [SearchSource, string])[] = [
  ["readme", "README"],
  ["release", "Releases"],
  ["video", "Vídeos"],
  ["transcripcion", "Transcripciones"],
  ["manual", "Manuales"],
];

const CHECKBOX = "size-4 shrink-0 accent-action outline-none";

/** Chip that holds a checkbox: checked is the native tick plus tint, border and weight. */
const CHIP =
  "min-h-10 max-w-full cursor-pointer gap-2 rounded-3xl border border-field-line bg-field px-3 py-1 font-normal leading-snug wrap-anywhere sm:px-4 has-checked:border-field-focus has-checked:font-semibold has-checked:inset-ring-1 has-checked:inset-ring-field-focus has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-field-focus";

/** SPEC007 / RF7 — Native GET form to `/buscar`: the URL is the state, it works without JS. */
export function SearchForm({
  idPrefix,
  q,
  fw,
  sinfw,
  withFirmware = false,
  error,
  autoFocus,
  filters,
}: Props) {
  const errorId = `${idPrefix}-error`;
  // The firmware message is the only one about the second field; any other error is about the query.
  const fwError = Boolean(error?.startsWith("Firmware"));
  // Folded in a native <details>, so the filters do not push the results down on mobile. It stays closed with
  // filters set: the count here and the chips above the results say which ones.
  const activeCount = filters
    ? (filters.order !== "relevancia" ? 1 : 0) +
      filters.sources.length +
      (filters.since ? 1 : 0) +
      (filters.onlyActive ? 1 : 0) +
      (filters.repo ? 1 : 0) +
      (filters.channel ? 1 : 0)
    : 0;
  return (
    <div>
      <form action="/buscar" method="get" role="search" className="flex flex-col">
        {/* The suggestion list (SPEC025 / T3) is positioned against this box: see `suggestion-classes.ts`. */}
        <div data-suggestions-anchor="" className="relative">
          <div className={`${CAPSULE} flex-wrap border-[1.5px]`}>
            <div className={`${SEGMENT} flex-[1_1_100%] flex-col justify-center py-1.5 sm:flex-[1_1_14rem]`}>
              <label htmlFor={`${idPrefix}-q`} className={`${SEGMENT_LABEL} cursor-text`}>
                Buscar en las fuentes de la scene
              </label>
              <input
                id={`${idPrefix}-q`}
                name="q"
                type="search"
                defaultValue={q}
                placeholder="kstuff 10.01, exploit webkit…"
                required
                minLength={2}
                maxLength={MAX_QUERY_LENGTH}
                autoComplete="off"
                autoFocus={autoFocus}
                aria-invalid={error && !fwError ? true : undefined}
                aria-describedby={error ? errorId : undefined}
                className={`${SEGMENT_INPUT} text-base leading-6`}
              />
            </div>
            {withFirmware && <span aria-hidden className={DIVIDER} />}
            {withFirmware && (
              // One line on phones (label beside the field).
              <div className={`${SEGMENT} flex-[1_1_8rem] flex-row flex-wrap items-center gap-x-2 sm:w-44 sm:flex-nowrap sm:flex-none sm:flex-col sm:items-stretch sm:justify-center sm:gap-0`}>
                <label htmlFor={`${idPrefix}-fw`} className={`${SEGMENT_LABEL} cursor-text`}>
                  Firmware <span className="font-normal text-muted-foreground max-sm:sr-only">(opcional)</span>
                </label>
                <input
                  id={`${idPrefix}-fw`}
                  name="fw"
                  defaultValue={fw}
                  placeholder="13.60"
                  inputMode="decimal"
                  autoComplete="off"
                  aria-invalid={fwError ? true : undefined}
                  aria-describedby={error ? errorId : undefined}
                  className={`${SEGMENT_INPUT} min-h-10 flex-1 font-mono text-base leading-6 sm:min-h-0 sm:flex-none`}
                />
              </div>
            )}
            {sinfw && !fw && <input type="hidden" name="sinfw" value={sinfw} />}
            <Button
              type="submit"
              className={`${CAPSULE_BUTTON} ${withFirmware ? "" : "max-sm:w-full"} sm:min-h-13`}
            >
              <Search aria-hidden className="group-data-busy/live:hidden" />
              <LoaderCircle aria-hidden className="hidden animate-spin group-data-busy/live:block motion-reduce:animate-none" />
              Buscar
            </Button>
          </div>
          <SearchSuggestions />
        </div>
        {error && (
          <p id={errorId} role="alert" className="mt-2 flex items-start gap-1.5 text-sm font-medium text-destructive">
            <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            {error}
          </p>
        )}
        {filters && (
          <details className="group mt-1 sm:mt-3">
            <summary className="flex min-h-6 w-fit max-w-full cursor-pointer list-none flex-wrap items-center gap-2 rounded-3xl px-1 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-field-focus focus-visible:ring-offset-2 focus-visible:ring-offset-background [&::-webkit-details-marker]:hidden">
              <SlidersHorizontal aria-hidden className="size-4" />
              Filtros y orden
              {activeCount > 0 && (
                <span className="rounded-full bg-field-tint px-2 py-0.5 text-xs font-semibold">
                  {activeCount === 1 ? "1 activo" : `${activeCount} activos`}
                </span>
              )}
              <ChevronDown
                aria-hidden
                className="size-4 transition-transform group-open:rotate-180 motion-reduce:transition-none"
              />
            </summary>
            <div className="mt-3 flex w-full flex-wrap items-end gap-x-4 gap-y-4 rounded-3xl bg-field-tint p-3 sm:p-5">
              <div className="order-2 flex flex-col gap-1.5 max-sm:w-full [&>[data-slot=native-select-wrapper]]:w-full sm:min-w-52">
                <Label htmlFor={`${idPrefix}-orden`}>Ordenar por</Label>
                <NativeSelect
                  id={`${idPrefix}-orden`}
                  name="orden"
                  defaultValue={filters.order}
                >
                  <NativeSelectOption value="relevancia">
                    Relevancia
                  </NativeSelectOption>
                  <NativeSelectOption value="fecha">
                    Más recientes
                  </NativeSelectOption>
                </NativeSelect>
              </div>
              <div className="order-2 flex flex-col gap-1.5 max-sm:w-full [&>[data-slot=native-select-wrapper]]:w-full sm:min-w-52">
                <Label htmlFor={`${idPrefix}-desde`}>Publicado</Label>
                <NativeSelect
                  id={`${idPrefix}-desde`}
                  name="desde"
                  defaultValue={filters.since ?? ""}
                >
                  <NativeSelectOption value="">
                    Cualquier fecha
                  </NativeSelectOption>
                  <NativeSelectOption value="semana">
                    Última semana
                  </NativeSelectOption>
                  <NativeSelectOption value="mes">
                    Último mes
                  </NativeSelectOption>
                  <NativeSelectOption value="año">
                    Último año
                  </NativeSelectOption>
                </NativeSelect>
              </div>
              <fieldset className="order-1 flex w-full min-w-0 flex-col">
                <legend className="mb-2 text-sm leading-none font-medium">
                  Tipo de fuente (sin marcar = todos)
                </legend>
                <div className="flex flex-wrap gap-2">
                  {SOURCE_OPTIONS.map(([value, label]) => (
                    <Label
                      key={value}
                      htmlFor={`${idPrefix}-fuente-${value}`}
                      className={CHIP}
                    >
                      <input
                        id={`${idPrefix}-fuente-${value}`}
                        type="checkbox"
                        name="fuente"
                        value={value}
                        defaultChecked={filters.sources.includes(value)}
                        className={CHECKBOX}
                      />
                      {label}
                    </Label>
                  ))}
                </div>
              </fieldset>
              <Label
                htmlFor={`${idPrefix}-estado`}
                className={`${CHIP} order-3`}
              >
                <input
                  id={`${idPrefix}-estado`}
                  type="checkbox"
                  name="estado"
                  value="activo"
                  defaultChecked={filters.onlyActive}
                  className={CHECKBOX}
                />
                Ocultar versiones de prueba
              </Label>
              {filters.repo && (
                <input type="hidden" name="repo" value={filters.repo} />
              )}
              {filters.channel && (
                <input type="hidden" name="canal" value={filters.channel} />
              )}
            </div>
          </details>
        )}
      </form>
    </div>
  );
}
