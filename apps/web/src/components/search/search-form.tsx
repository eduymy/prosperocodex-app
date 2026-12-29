import { ChevronDown, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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

const CHECKBOX =
  "size-5 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2";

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
    <div className="flex flex-col gap-2">
      <form
        action="/buscar"
        method="get"
        role="search"
        className="flex flex-wrap items-end gap-2 sm:gap-3"
      >
        <div className="flex min-w-[min(14rem,100%)] flex-1 flex-col gap-1.5">
          <Label htmlFor={`${idPrefix}-q`}>
            Buscar en las fuentes de la scene
          </Label>
          <Input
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
          />
        </div>
        {withFirmware && (
          // Label beside the field on phones, to save a line.
          <div className="flex flex-wrap items-center gap-2 sm:flex-col sm:items-stretch sm:gap-1.5">
            <Label htmlFor={`${idPrefix}-fw`}>Firmware (opcional)</Label>
            <Input
              id={`${idPrefix}-fw`}
              name="fw"
              defaultValue={fw}
              placeholder="13.60"
              inputMode="decimal"
              autoComplete="off"
              aria-invalid={fwError ? true : undefined}
              aria-describedby={error ? errorId : undefined}
              className="w-20 font-mono sm:w-28"
            />
          </div>
        )}
        {sinfw && !fw && <input type="hidden" name="sinfw" value={sinfw} />}
        <Button type="submit">
          <Search aria-hidden />
          Buscar
        </Button>
        {filters && (
          <details className="group w-full sm:border-t sm:border-border sm:pt-3"
          >
            <summary className="flex min-h-6 w-fit cursor-pointer items-center gap-2 rounded-sm text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background">
              <ChevronDown
                aria-hidden
                className="size-4 transition-transform group-open:rotate-180 motion-reduce:transition-none"
              />
              Filtros y orden
              {activeCount > 0 && (
                <span className="rounded-4xl bg-secondary px-2 py-0.5 text-xs text-secondary-foreground">
                  {activeCount === 1 ? "1 activo" : `${activeCount} activos`}
                </span>
              )}
            </summary>
            <div className="mt-4 flex w-full flex-wrap items-start gap-x-6 gap-y-4">
              <div className="flex flex-col gap-1.5">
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
              <div className="flex flex-col gap-1.5">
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
              <fieldset className="flex min-w-0 flex-col gap-1.5">
                <legend className="mb-1.5 text-sm leading-none font-medium">
                  Tipo de fuente (sin marcar = todos)
                </legend>
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  {SOURCE_OPTIONS.map(([value, label]) => (
                    <Label
                      key={value}
                      htmlFor={`${idPrefix}-fuente-${value}`}
                      className="min-h-6 gap-2 font-normal"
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
                className="min-h-6 gap-2 self-end font-normal"
              >
                <input
                  id={`${idPrefix}-estado`}
                  type="checkbox"
                  name="estado"
                  value="activo"
                  defaultChecked={filters.onlyActive}
                  className={CHECKBOX}
                />
                Ocultar fuentes con alerta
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
      {error && (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
