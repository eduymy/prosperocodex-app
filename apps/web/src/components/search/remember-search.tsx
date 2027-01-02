"use client";

import { useEffect } from "react";
import { rememberSearch } from "./recent-searches-store";

/**
 * SPEC034 / RF1 — Saves the search on screen. It only depends on the text and the chosen firmware, so
 * changing a filter saves nothing.
 */
export function RememberSearch({ q, fw }: { q: string; fw: string }) {
  useEffect(() => {
    rememberSearch({ q, fw });
  }, [q, fw]);
  return null;
}
