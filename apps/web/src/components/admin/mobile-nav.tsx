"use client";

import { Menu } from "lucide-react";
import dynamic from "next/dynamic";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";

// The drawer (Radix Dialog + Sheet) is fetched on the first tap, so it is not part of the first load.
const MobileNavSheet = dynamic(() => import("@/components/admin/mobile-nav-sheet").then((m) => m.MobileNavSheet), {
  ssr: false,
});

/** Button that opens the panel sections drawer on narrow screens (the sidebar is hidden under `md`). */
export function MobileNav() {
  const [open, setOpen] = useState(false);
  const [requested, setRequested] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button
        ref={triggerRef}
        variant="outline"
        size="icon"
        className="md:hidden"
        aria-label="Abrir menú del panel"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setRequested(true);
          setOpen(true);
        }}
      >
        <Menu aria-hidden />
      </Button>
      {requested ? <MobileNavSheet open={open} onOpenChange={setOpen} triggerRef={triggerRef} /> : null}
    </>
  );
}
