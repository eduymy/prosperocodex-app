"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, type RefObject } from "react";
import { PanelNav } from "@/components/admin/panel-nav";
import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";

/** Lazy-loaded drawer content, see `MobileNav`. Focus returns to the trigger button on close. */
export function MobileNavSheet({
  open,
  onOpenChange,
  triggerRef,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  triggerRef: RefObject<HTMLButtonElement | null>;
}) {
  const contentRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const shownPath = useRef(pathname);
  // Closed once the section has arrived: until then its link says it is loading.
  useEffect(() => {
    if (shownPath.current === pathname) return;
    shownPath.current = pathname;
    onOpenChange(false);
  }, [pathname, onOpenChange]);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        ref={contentRef}
        side="left"
        // Start at the dialog itself (title first), not at the last control, so Tab follows the visual order.
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          contentRef.current?.focus();
        }}
        className="w-64 bg-sidebar p-4"
        // The button is not a SheetTrigger (the drawer loads lazily), so Radix cannot restore the focus itself.
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          triggerRef.current?.focus();
        }}
      >
        <SheetHeader className="p-0">
          {/* Under 375px the drawer is too narrow for logo and title side by side: the logo goes above. */}
          <SheetTitle className="flex items-center gap-2 pr-8 max-[375px]:flex-col max-[375px]:items-start max-[375px]:gap-1 max-[375px]:pr-0">
            <Logo className="size-6" />
            Panel de administración
          </SheetTitle>
          <SheetDescription className="sr-only">Secciones del panel</SheetDescription>
        </SheetHeader>
        <PanelNav onNavigate={() => onOpenChange(false)} />
        <ThemeToggle className="mt-auto self-start" />
      </SheetContent>
    </Sheet>
  );
}
