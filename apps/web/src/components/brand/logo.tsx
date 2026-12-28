import { LOGO_ARCS, LOGO_DOT_RADIUS, LOGO_STROKE } from "@/components/brand/logo-geometry";
import { cn } from "@/lib/utils";

/**
 * Prospero Codex mark (SPEC022 / RF1). Server component, takes the text colour (`currentColor`).
 * Decorative by default (next to the name); pass `label` only when it stands alone.
 * Size it with a `size-*` class (default `size-8`).
 */
export function Logo({ className, label }: { className?: string; label?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      stroke="currentColor"
      strokeWidth={LOGO_STROKE}
      strokeLinecap="round"
      className={cn("size-8 shrink-0", className)}
      focusable="false"
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      {LOGO_ARCS.map((d) => (
        <path key={d} d={d} />
      ))}
      <circle cx="16" cy="16" r={LOGO_DOT_RADIUS} fill="currentColor" stroke="none" />
    </svg>
  );
}
