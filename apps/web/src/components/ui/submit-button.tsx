"use client";

import { Loader2 } from "lucide-react";
import type { ComponentProps } from "react";
import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";

type Props = ComponentProps<typeof Button> & {
  /** Text shown while the form is being sent, e.g. "Guardando…". */
  pendingText?: string;
};

/**
 * Submit button with a sending state: spinner, `pendingText` and disabled until the server action
 * finishes (also after a redirect, until the next page arrives), so it cannot be pressed twice.
 * `useFormStatus` reads the closest parent <form>, so the button must be rendered inside it
 * (a button tied to a form through the `form` attribute from outside does not see the status).
 */
export function SubmitButton({ children, pendingText = "Guardando…", disabled, ...props }: Props) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={disabled || pending} aria-busy={pending} {...props}>
      {pending ? (
        <>
          <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden />
          <span role="status">{pendingText}</span>
        </>
      ) : (
        children
      )}
    </Button>
  );
}
