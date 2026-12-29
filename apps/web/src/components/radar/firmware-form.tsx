import { ArrowRight, CircleAlert } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { CAPSULE, CAPSULE_BUTTON, SEGMENT, SEGMENT_INPUT, SEGMENT_LABEL } from "@/components/ui/capsule";

type Props = {
  value?: string;
  versions: string[];
  error?: string | null;
  /** Page the form submits to (`?fw=13.60`). Defaults to the home page. */
  action?: string;
  /** Link of each quick chip. Defaults to `${action}?fw=<version>`. */
  chipHref?: (version: string) => string;
  /** `/firmware`: large and centred, inside `FirmwarePanel`. */
  hero?: boolean;
  /** Latest firmware published by Sony: its chip says so. */
  latest?: string;
};

/** SPEC025 / D6 — Tinted panel of `/firmware`, with the mark behind. Also the fallback while the radar loads. */
export function FirmwarePanel({ children }: { children: ReactNode }) {
  return (
    <div className="relative isolate flex flex-col items-center gap-4 overflow-hidden rounded-3xl bg-field-tint px-3 py-6 text-center sm:px-6 sm:py-8">
      <Logo className="pointer-events-none absolute -top-20 left-1/2 -z-10 size-96 -translate-x-1/2 text-action opacity-10" />
      <h2 id="consola" className="font-display text-xl font-bold text-balance sm:text-2xl">
        ¿En qué firmware está tu PS5?
      </h2>
      {children}
    </div>
  );
}

const CHIP =
  "inline-flex min-w-16 items-center justify-center gap-1.5 rounded-full border border-field-line bg-field px-3 font-mono text-sm outline-none hover:bg-field-tint focus-visible:ring-2 focus-visible:ring-field-focus focus-visible:ring-offset-2 focus-visible:ring-offset-background aria-[current]:border-action aria-[current]:bg-action aria-[current]:font-bold aria-[current]:text-action-foreground";

/** Version selector: a plain GET form (`/?fw=13.60`, works without JS) plus quick chips. */
export function FirmwareForm({ value, versions, error, action = "/", chipHref, hero = false, latest }: Props) {
  const hrefFor = chipHref ?? ((v: string) => `${action}?fw=${v}`);
  const body = (
    <>
      <form action={action} method="get" className={`w-full ${hero ? "max-w-md text-center" : "max-w-sm text-left"}`}>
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
              className={`${SEGMENT_INPUT} font-mono ${hero ? "h-11 text-center text-3xl font-semibold sm:h-12 sm:text-4xl" : "text-base leading-6"}`}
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
        <ul aria-label="Versiones habituales" className={`flex flex-wrap gap-2 ${hero ? "justify-center" : ""}`}>
          {versions.map((v) => (
            <li key={v} className="flex">
              <Link
                href={hrefFor(v)}
                aria-current={v === value ? "true" : undefined}
                className={`${CHIP} ${hero ? "min-h-11" : "min-h-8"}`}
              >
                {v}
                {hero && v === latest && <span className="font-sans text-xs font-medium">última</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
  if (hero) return <FirmwarePanel>{body}</FirmwarePanel>;
  return <div className="flex flex-col gap-3">{body}</div>;
}
