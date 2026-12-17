import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MAX_QUERY_LENGTH } from "@/lib/search";

type Props = {
  /** Prefix of the field ids, so the page can hold two forms (header box and results page). */
  idPrefix: string;
  q?: string;
  fw?: string;
  /** Adds the optional firmware field (the home box only asks for the query). */
  withFirmware?: boolean;
  error?: string | null;
  autoFocus?: boolean;
};

/** SPEC007 / RF7 — Native GET form to `/buscar`: the URL is the state, it works without JS. */
export function SearchForm({ idPrefix, q, fw, withFirmware = false, error, autoFocus }: Props) {
  const errorId = `${idPrefix}-error`;
  // The firmware message is the only one about the second field; any other error is about the query.
  const fwError = Boolean(error?.startsWith("Firmware"));
  return (
    <div className="flex flex-col gap-2">
      <form action="/buscar" method="get" role="search" className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-56 flex-1 flex-col gap-1.5">
          <Label htmlFor={`${idPrefix}-q`}>Buscar en las fuentes de la scene</Label>
          <Input
            id={`${idPrefix}-q`}
            name="q"
            type="search"
            defaultValue={q}
            placeholder="kstuff 10.01, exploit webkit, etiquetas de firmware…"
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
          <div className="flex flex-col gap-1.5">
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
              className="w-28 font-mono"
            />
          </div>
        )}
        <Button type="submit">
          <Search aria-hidden />
          Buscar
        </Button>
      </form>
      {error && (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
