"use client";

import { useState, type ReactNode } from "react";

/**
 * SPEC033 / RF9 — A native `<details>` that only takes `open` when it appears. The server draws the list again
 * after each action, and which day starts open can change meanwhile (the first alert of today arrives): what
 * the user has opened or closed stays as it is.
 */
export function DayDetails({ open, children }: { open: boolean; children: ReactNode }) {
  const [initial] = useState(open);
  return (
    <details open={initial} className="rounded-md border">
      {children}
    </details>
  );
}
