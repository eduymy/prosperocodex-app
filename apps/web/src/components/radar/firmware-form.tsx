import { ArrowRight, CircleAlert } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { CAPSULE, CAPSULE_BUTTON, SEGMENT, SEGMENT_INPUT, SEGMENT_LABEL } from "@/components/ui/capsule";

type Props = {
  value?: string;
  /** Quick chips (the home card). `/firmware` has none: its chart links the same versions (SPEC028 / D7). */
  versions?: string[];
  error?: string | null;
  /** Page the form submits to (`?fw=13.60`). Defaults to the home page. */
  action?: string;
  /** Link of each quick chip. Defaults to `${action}?fw=<version>`. */
  chipHref?: (version: string) => string;
  /** `/firmware`: large, inside `FirmwarePanel`. */
  hero?: boolean;
};

/**
 * SPEC025 / D6, SPEC028 / D1 — Tinted panel of `/firmware`, with the mark behind: the question and the field,
 * and the latest firmware of Sony (`latest`) beside them when there is room. Also the loading fallback.
 */
export function FirmwarePanel({ children, latest }: { children: ReactNode; latest?: ReactNode }) {
  return (
    <div className="@container relative isolate overflow-hidden rounded-3xl bg-field-tint px-3 py-4 sm:px-6 sm:py-5">
      <Logo className="pointer-events-none absolute -top-20 -right-20 -z-10 size-80 text-action opacity-10" />
      <div className="grid gap-4 @2xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] @2xl:items-center @2xl:gap-8">
        <div className="flex min-w-0 flex-col gap-3">
          <h2 id="consola" className="font-display text-xl font-bold text-balance sm:text-2xl">
            ¿En qué firmware está tu PS5?
          </h2>
          {children}
        </div>
        {latest && <div className="min-w-0 @2xl:border-l @2xl:border-field-line/50 @2xl:pl-8">{latest}</div>}
      </div>
    </div>
  );
}

const CHIP =
  "inline-flex min-w-16 items-center justify-center gap-1.5 rounded-full border border-field-line bg-field px-3 font-mono text-sm outline-none hover:bg-field-tint focus-visible:ring-2 focus-visible:ring-field-focus focus-visible:ring-offset-2 focus-visible:ring-offset-background aria-[current]:border-action aria-[current]:bg-action aria-[current]:font-bold aria-[current]:text-action-foreground";

/** Version selector: a plain GET form (`/?fw=13.60`, works without JS), with quick chips if given. */
export function FirmwareForm({ value, versions = [], error, action = "/", chipHref, hero = false }: Props) {
  const hrefFor = chipHref ?? ((v: string) => `${action}?fw=${v}`);
  return (
    <div className="flex flex-col gap-3">
      <form action={action} method="get" className={`w-full text-left ${hero ? "max-w-md" : "max-w-sm"}`}>
        <div className={`${CAPSULE} flex-wrap ${hero ? "border-2" : "border-[1.5px]"}`}>
          {/* The segment takes all the free space; the button only grows when it wraps (large text). */}
          <div className={`${SEGMENT} flex-[999_1_7rem] flex-col justify-center py-1 sm:py-1.5`}>
            <label htmlFor="fw" className={`${SEGMENT_LABEL} cursor-text`}>
              Firmware de tu consola
            </label>
            <input
              id="fw"
              name="fw"
              defaultValue={value}
              placeholder="13.60"
              inputMode="decimal"
              autoComplete="off"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "fw-error" : undefined}
              className={`${SEGMENT_INPUT} font-mono ${hero ? "h-9 text-2xl font-semibold sm:h-10 sm:text-3xl" : "text-base leading-6"}`}
            />
          </div>
          <Button type="submit" className={`${CAPSULE_BUTTON} grow ${hero ? "px-4 sm:px-6" : "px-4"}`}>
            Consultar
            {hero && <ArrowRight aria-hidden className="max-sm:hidden" />}
          </Button>
        </div>
      </form>
      {error && (
        <p id="fw-error" role="alert" className="flex items-start gap-1.5 text-sm font-medium text-destructive">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      )}
      {versions.length > 0 && (
        <ul aria-label="Versiones habituales" className="flex flex-wrap gap-2">
          {versions.map((v) => (
            <li key={v} className="flex">
              <Link href={hrefFor(v)} aria-current={v === value ? "true" : undefined} className={`${CHIP} min-h-8`}>
                {v}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
