"use client";

import dynamic from "next/dynamic";
import { useRef, useState, type ComponentProps } from "react";
import { SubmitButton } from "@/components/ui/submit-button";

// The AlertDialog JS (Radix) is fetched on the first click, only on pages that render a ConfirmDialog.
const ConfirmDialogContent = dynamic(
  () => import("@/components/ui/confirm-dialog-content").then((m) => m.ConfirmDialogContent),
  { ssr: false },
);

type Props = Omit<ComponentProps<typeof SubmitButton>, "type"> & {
  /** What is going to be deleted, named in the dialog: "la entrada kstuff-ng · 1.00–13.60". */
  itemLabel: string;
  /** Verb of the dialog title, to match the button: "Borrar" (default) or "Quitar". */
  verb?: string;
  /** Label of the confirm button inside the dialog. */
  confirmText?: string;
  /** Text under the title. Default: "Esta acción no se puede deshacer." (change it when the action is reversible). */
  description?: string;
};

/**
 * Submit button for actions that delete data (SPEC012 / RF8). Progressive enhancement: it is a plain
 * `type="submit"` button, so without JS the form is sent with no confirmation. With JS, the click is
 * intercepted, an accessible AlertDialog names the item and, on confirm, the form is sent with
 * `requestSubmit(button)` (so `useFormStatus` and the button's name/value keep working).
 * Like `SubmitButton`, it must be rendered inside the `<form>` it sends.
 */
export function ConfirmDialog({
  itemLabel,
  verb = "Borrar",
  confirmText = "Borrar",
  description,
  pendingText = "Borrando…",
  children,
  onClick,
  variant = "destructive",
  ...props
}: Props) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [requested, setRequested] = useState(false);

  return (
    <>
      <SubmitButton
        ref={buttonRef}
        variant={variant}
        pendingText={pendingText}
        aria-haspopup="dialog"
        {...props}
        onClick={(event) => {
          onClick?.(event);
          if (event.defaultPrevented) return;
          event.preventDefault();
          setRequested(true);
          setOpen(true);
        }}
      >
        {children}
      </SubmitButton>
      {requested ? (
        <ConfirmDialogContent
          open={open}
          onOpenChange={setOpen}
          itemLabel={itemLabel}
          verb={verb}
          confirmText={confirmText}
          description={description}
          destructive={variant === "destructive"}
          onConfirm={() => {
            const button = buttonRef.current;
            setOpen(false);
            // requestSubmit with a submitter does not fire a click, so this does not reopen the dialog.
            button?.form?.requestSubmit(button);
          }}
          onCloseFocus={() => buttonRef.current?.focus()}
        />
      ) : null}
    </>
  );
}
