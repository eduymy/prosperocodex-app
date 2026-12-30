"use client";

import { useEffect } from "react";

/**
 * SPEC030 / RF3 — After deciding a batch the page comes back and the pressed button is gone: the focus goes to
 * the report, so it is read out and the keyboard carries on from there (with "Deshacer" next).
 */
export function FocusOnMount({ id }: { id: string }) {
  useEffect(() => {
    document.getElementById(id)?.focus();
  }, [id]);
  return null;
}
