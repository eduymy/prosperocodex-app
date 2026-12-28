"use client";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

/** Lazy-loaded dialog of `ConfirmDialog`: focus is trapped, Escape cancels and focus returns to the button. */
export function ConfirmDialogContent({
  open,
  onOpenChange,
  itemLabel,
  verb,
  confirmText,
  description = "Esta acción no se puede deshacer.",
  destructive = true,
  onConfirm,
  onCloseFocus,
}: {
  description?: string;
  destructive?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  itemLabel: string;
  verb: string;
  confirmText: string;
  onConfirm: () => void;
  onCloseFocus: () => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          onCloseFocus();
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle className="font-semibold">¿{verb} {itemLabel}?</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction variant={destructive ? "destructive-solid" : "default"} onClick={onConfirm}>{confirmText}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
