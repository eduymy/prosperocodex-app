"use client";

import { XIcon } from "lucide-react";
import { Dialog } from "radix-ui";
import type { ReactNode, RefObject } from "react";
import { Button } from "@/components/ui/button";

type Props = {
  open: boolean;
  onClose: () => void;
  title: string;
  /** With unsaved changes, a click outside does not close. */
  dirty: RefObject<boolean>;
  /** While saving nothing closes the window, and it is announced. */
  saving: boolean;
  onReturnFocus: () => void;
  children: ReactNode;
};

/** SPEC029 / D6 — Modal window of the entry editor: its own scroll, so it fits at 320px and with large text. */
export function EntryDialog({ open, onClose, title, dirty, saving, onReturnFocus, children }: Props) {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay
          // A click on it must not take the focus out of the window when it stays open.
          onMouseDown={(event) => event.preventDefault()}
          className="fixed inset-0 z-50 bg-black/50 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0 motion-reduce:animate-none" />
        <Dialog.Content
          aria-describedby={undefined}
          // The form arrives after the window: focus stays on the window, so no keyboard pops up on a phone.
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            (event.currentTarget as HTMLElement).focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            onReturnFocus();
          }}
          onInteractOutside={(event) => {
            if (saving || dirty.current) event.preventDefault();
          }}
          className="fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-lg outline-none data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0 motion-reduce:animate-none"
        >
          {/*
           * One scroll for the whole window, title included: with large text a long name is taller than a phone.
           * The scroll padding keeps a focused field clear of the fixed buttons (WCAG 2.4.11).
           */}
          <div
            // Tab wrapping around moves the focus without scrolling: bring it into view (WCAG 2.4.7).
            onFocus={(event) => event.target.scrollIntoView({ block: "nearest", behavior: "instant" })}
            className="flex min-h-0 scroll-pb-24 flex-col gap-3 overflow-y-auto overscroll-contain px-4"
          >
            <div className="-mx-4 flex items-start gap-2 border-b p-3 pl-4">
              <Dialog.Title className="min-w-0 flex-1 self-center text-lg font-semibold wrap-anywhere">{title}</Dialog.Title>
              <Dialog.Close asChild>
                <Button variant="ghost" size="icon" aria-label="Cerrar" aria-disabled={saving} className="aria-disabled:opacity-50">
                  <XIcon aria-hidden />
                </Button>
              </Dialog.Close>
            </div>
            {children}
            <p role="status" className="sr-only">
              {saving ? "Guardando…" : ""}
            </p>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
