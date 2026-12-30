/** SPEC028 / RNF2 — Classes shared by the native `<details>` of the radar (no JavaScript). */

/** A `<summary>` without its default marker: the chevron inside says whether it is open. */
export const summaryClass =
  "cursor-pointer list-none rounded-[inherit] outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset [&::-webkit-details-marker]:hidden";

/** Goes on the chevron of a `<details className="group">`. */
export const chevronClass = "size-5 shrink-0 group-open:rotate-180";
