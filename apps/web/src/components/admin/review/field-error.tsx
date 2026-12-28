import type { ReviewContext } from "@/components/admin/review/queue";

const errorId = (ctx: ReviewContext) => `${ctx.queue}-field-error`;

/** Attributes of a control of a queue form: invalid and described by the message when it is the rejected one. */
export const invalidProps = (ctx: ReviewContext, name: string) =>
  ctx.draft?.field === name ? ({ "aria-invalid": true, "aria-describedby": errorId(ctx) } as const) : {};

/** The message, next to its control and outside its label. */
export function FieldError({ ctx, name }: { ctx: ReviewContext; name: string }) {
  if (ctx.draft?.field !== name) return null;
  return (
    <p id={errorId(ctx)} className="text-sm font-medium text-destructive">
      ✗ {ctx.draft.error}
    </p>
  );
}
