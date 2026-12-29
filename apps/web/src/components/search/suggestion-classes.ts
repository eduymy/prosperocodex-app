/**
 * SPEC025 / T3 — Look of the suggestion list of the search box (ARIA combobox), without its logic.
 * The list goes inside the box that holds the capsule in `SearchForm` (`data-suggestions-anchor`, positioned),
 * and stays under the fixed header (`z-40`). The active option is the one with `aria-selected`.
 * `suggestion-box.ts` sets its `top`: under the capsule or, when the capsule takes two rows (phones), right
 * under the text segment (`data-attached`), covering the rest so both read as one piece.
 */
export const SUGGESTION_LIST =
  "absolute inset-x-0 z-30 max-h-[min(19rem,40dvh)] overflow-y-auto rounded-3xl border-[1.5px] border-field-line bg-popover py-1.5 text-popover-foreground shadow-xl data-attached:rounded-t-none data-attached:rounded-b-[1.625rem] data-attached:border-t-field-line/50";

export const SUGGESTION_OPTION =
  "mx-1.5 flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-2xl px-3.5 text-sm hover:bg-field-tint aria-selected:bg-field-tint aria-selected:inset-ring-2 aria-selected:inset-ring-field-focus sm:px-4";

export const SUGGESTION_NAME = "min-w-0 font-semibold wrap-anywhere";

export const SUGGESTION_CATEGORY = "shrink-0 text-xs text-muted-foreground";

/** The typed part inside a name: underlined, not colour alone. */
export const SUGGESTION_MATCH = "bg-transparent text-action underline decoration-2 underline-offset-4";
