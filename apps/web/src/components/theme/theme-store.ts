"use client";

import { useEffect } from "react";
import { isDark, parseTheme, THEME_KEY, type Theme } from "@/lib/theme";

/** Browser side of the theme, shared by the public switch and the panel switch so they stay in step. */

const listeners = new Set<() => void>();

export function storedTheme(): Theme {
  try {
    return parseTheme(localStorage.getItem(THEME_KEY));
  } catch {
    return "system";
  }
}

function apply(theme: Theme) {
  const dark = isDark(theme, matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
}

export function chooseTheme(theme: Theme) {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {}
  apply(theme);
  listeners.forEach((l) => l());
}

export function subscribeTheme(notify: () => void) {
  listeners.add(notify);
  window.addEventListener("storage", notify);
  return () => {
    listeners.delete(notify);
    window.removeEventListener("storage", notify);
  };
}

/**
 * Re-applies the theme on mount (React clears <html> attributes on the dev remount), follows the OS while
 * nothing is chosen and picks up a choice made in another tab. Every switch calls it.
 */
export function useThemeSync() {
  useEffect(() => {
    const sync = () => apply(storedTheme());
    sync();
    const media = matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", sync);
    window.addEventListener("storage", sync);
    return () => {
      media.removeEventListener("change", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
}
