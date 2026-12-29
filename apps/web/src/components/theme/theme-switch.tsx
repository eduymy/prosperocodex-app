"use client";

import { ThemeIcon } from "@/components/theme/theme-icon";
import { chooseTheme, useThemeSync } from "@/components/theme/theme-store";
import { oppositeTheme } from "@/lib/theme";

/**
 * One-button light / dark switch of the public header (SPEC022 / RF6, D4). The server does not know the
 * theme, so both icons and both names are in the HTML and the `.dark` class (set by ThemeScript before the
 * first paint) picks one: no flash, no hydration mismatch and never a false name. `display: none` also
 * removes the other name from the accessibility tree.
 * No `cn` here: it would add `clsx` and `tailwind-merge` to the first load of every public page.
 */
export function ThemeSwitch({ className }: { className?: string }) {
  useThemeSync();

  return (
    <button
      type="button"
      onClick={() => chooseTheme(oppositeTheme(document.documentElement.classList.contains("dark")))}
      className={`inline-flex size-10 shrink-0 items-center justify-center rounded-full outline-none transition-colors ${className ?? ""}`}
    >
      <span aria-hidden title="Cambiar a tema oscuro" className="flex size-full items-center justify-center dark:hidden">
        <ThemeIcon name="dark" className="size-5" />
      </span>
      <span aria-hidden title="Cambiar a tema claro" className="hidden size-full items-center justify-center dark:flex">
        <ThemeIcon name="light" className="size-5" />
      </span>
      <span className="sr-only dark:hidden">Cambiar a tema oscuro</span>
      <span className="sr-only hidden dark:inline">Cambiar a tema claro</span>
    </button>
  );
}
