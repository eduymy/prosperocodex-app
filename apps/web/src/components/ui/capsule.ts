/**
 * SPEC025 / D6 — Classes of the "capsule" forms: one rounded piece with the fields and the button, each label
 * inside its segment. Plain strings, so client components can use them without `cn`.
 * The gap around each segment is what keeps its focus ring (drawn inset) away from the divider, the button
 * and the border of the capsule: do not remove it.
 */

/** The piece itself. The use site adds the wrapping and the border width (no `cn` to merge conflicts). */
export const CAPSULE =
  "flex items-stretch gap-1 rounded-[1.625rem] border-field-line bg-field p-1 text-foreground shadow-lg shadow-action/10 sm:gap-2 sm:rounded-[2.125rem] sm:p-1.5";

/** A field with its label. Focus: tint and inset ring. Error: red ring and red label. */
export const SEGMENT =
  "group/segment flex min-w-0 cursor-text rounded-[1.375rem] px-4 focus-within:bg-field-tint focus-within:inset-ring-2 focus-within:inset-ring-field-focus has-aria-invalid:inset-ring-2 has-aria-invalid:inset-ring-destructive has-aria-invalid:focus-within:inset-ring-field-focus sm:rounded-full sm:px-5";

export const SEGMENT_LABEL =
  "text-xs leading-4 font-semibold text-action group-has-aria-invalid/segment:text-destructive";

export const SEGMENT_INPUT =
  "w-full min-w-0 bg-transparent outline-none placeholder:text-muted-foreground";

/* SEGMENT_INPUT has no text size: the use site adds it (16px at least, or iOS zooms on focus). */

/** Line between two segments: horizontal when the capsule takes two rows. */
export const DIVIDER = "mx-4 h-px basis-full bg-field-line/50 sm:mx-0 sm:my-2 sm:h-auto sm:w-px sm:basis-auto sm:self-stretch";

/** Goes on `Button`, over its default variant. */
export const CAPSULE_BUTTON =
  "h-auto min-h-10 gap-2 rounded-full bg-action px-6 text-[0.9375rem] font-semibold text-action-foreground hover:bg-action/90 focus-visible:ring-field-focus focus-visible:ring-offset-field";
