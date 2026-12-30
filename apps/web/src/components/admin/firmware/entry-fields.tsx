import type { ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type { EntryFieldValues } from "@/lib/admin/firmware-queue";
import { FIRMWARE_STATES } from "@/lib/admin/validation";
import { selectorOptions, type RepoCategory } from "@/lib/categories";
import { STATE_LABELS } from "@/lib/radar";

// A <label> that wraps its control: no ids needed.
const FIELD = "flex-col items-start gap-1.5 leading-snug";

type Props = {
  defaults: EntryFieldValues;
  /** Full names of the tracked repos. */
  repos: string[];
  /** Every category: the types of an entry. */
  categories: RepoCategory[];
  readOnlyId?: boolean;
  /** Render "Más campos" open: the error is about one of its fields. */
  openMore?: boolean;
  /** The field a queue rejected: attributes of its control and the message under it. */
  invalid?: { field: string; control: object; message: ReactNode };
};

/**
 * SPEC020 / RF5 — Fields of a matrix entry: range, state and source first, the rest under "Más campos".
 * The folded fields have no `required`, `max` or `type="url"`: the browser cannot focus an invalid control
 * inside a closed block and would block the submit in silence. The server validates them.
 */
export function EntryFields({ defaults, repos, categories, readOnlyId, openMore, invalid }: Props) {
  const control = (name: string) => (invalid?.field === name ? invalid.control : {});
  const message = (name: string) => (invalid?.field === name ? invalid.message : null);
  const current = defaults.repo_full_name;
  // SPEC028 / D10: an old "patched" row is not turned into "works" by the first option; the admin chooses.
  const retiredState = !(FIRMWARE_STATES as readonly string[]).includes(defaults.state);
  const repoOptions = current && !repos.some((r) => r.toLowerCase() === current.toLowerCase()) ? [current, ...repos] : repos;
  return (
    <>
      <div data-field className="flex flex-col gap-1.5">
        <Label className={`${FIELD} [&>*]:w-full`}>
          Firmware mínimo (vacío = hasta el máximo)
          <Input name="firmware_min" {...control("firmware_min")} defaultValue={defaults.firmware_min} inputMode="decimal" placeholder="Ej.: 7.00" />
        </Label>
        {message("firmware_min")}
      </div>
      <div data-field className="flex flex-col gap-1.5">
        <Label className={`${FIELD} [&>*]:w-full`}>
          Firmware máximo (vacío = en adelante)
          <Input name="firmware_max" {...control("firmware_max")} defaultValue={defaults.firmware_max} inputMode="decimal" placeholder="Ej.: 13.60" />
        </Label>
        {message("firmware_max")}
      </div>
      <p className="text-sm text-muted-foreground sm:col-span-2">Indica al menos uno de los dos.</p>
      <div data-field className="flex flex-col gap-1.5 sm:col-span-2">
        <Label className={`${FIELD}`}>
          Estado
          <NativeSelect name="state" {...control("state")} defaultValue={retiredState ? "" : defaults.state} className="w-full">
            {retiredState && <NativeSelectOption value="">Elige un estado</NativeSelectOption>}
            {FIRMWARE_STATES.map((s) => <NativeSelectOption key={s} value={s}>{STATE_LABELS[s]}</NativeSelectOption>)}
          </NativeSelect>
        </Label>
        {retiredState && (
          <p className="text-sm text-muted-foreground">Esta entrada tiene un estado que ya no se usa. Elige uno para poder guardarla.</p>
        )}
        {message("state")}
      </div>
      <div data-field className="flex flex-col gap-1.5 sm:col-span-2">
        <Label className={`${FIELD} [&>*]:w-full`}>
          Fuente (https; nunca enlaces de descarga de juegos, PKGs o firmwares)
          <Input type="url" name="source_url" {...control("source_url")} defaultValue={defaults.source_url} required />
        </Label>
        {message("source_url")}
      </div>
      <details open={openMore} className="rounded-lg border p-3 sm:col-span-2">
        <summary className="cursor-pointer rounded-sm py-0.5 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Más campos
        </summary>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div data-field className="flex flex-col gap-1.5">
            <Label className={`${FIELD} [&>*]:w-full`}>
              Identificador (kebab-case)
              <Input name="id" {...control("id")} defaultValue={defaults.id} readOnly={readOnlyId} />
            </Label>
            {message("id")}
          </div>
          <div data-field className="flex flex-col gap-1.5">
            <Label className={`${FIELD} [&>*]:w-full`}>
              Nombre
              <Input name="name" {...control("name")} defaultValue={defaults.name} maxLength={100} />
            </Label>
            {message("name")}
          </div>
          <div data-field className="flex flex-col gap-1.5">
            <Label className={FIELD}>
              Tipo
              <NativeSelect name="kind" {...control("kind")} defaultValue={defaults.kind} className="w-full">
                {selectorOptions(categories, defaults.kind).map((c) => <NativeSelectOption key={c.slug} value={c.slug}>{c.label}</NativeSelectOption>)}
              </NativeSelect>
            </Label>
            {message("kind")}
          </div>
          <div data-field className="flex flex-col gap-1.5">
            <Label className={FIELD}>
              Repositorio seguido
              <NativeSelect name="repo_full_name" {...control("repo_full_name")} defaultValue={current} className="w-full">
                <NativeSelectOption value="">Ninguno</NativeSelectOption>
                {repoOptions.map((r) => <NativeSelectOption key={r} value={r}>{r}</NativeSelectOption>)}
              </NativeSelect>
            </Label>
            {message("repo_full_name")}
          </div>
          <div data-field className="flex flex-col gap-1.5">
            <Label className={`${FIELD} [&>*]:w-full`}>
              Verificado el
              <Input type="date" name="verified_at" {...control("verified_at")} defaultValue={defaults.verified_at} />
            </Label>
            {message("verified_at")}
          </div>
          <div data-field className="flex flex-col gap-1.5 sm:col-span-2">
            <Label className={`${FIELD} [&>*]:w-full`}>
              Notas
              <Textarea name="notes" {...control("notes")} defaultValue={defaults.notes} rows={3} maxLength={1000} />
            </Label>
            {message("notes")}
          </div>
        </div>
      </details>
    </>
  );
}
