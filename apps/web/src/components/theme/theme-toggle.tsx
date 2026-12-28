"use client";

import { useSyncExternalStore } from "react";
import { ThemeIcon } from "@/components/theme/theme-icon";
import { chooseTheme, storedTheme, subscribeTheme, useThemeSync } from "@/components/theme/theme-store";
import type { Theme } from "@/lib/theme";

const OPTIONS: { value: Theme; label: string }[] = [
  { value: "light", label: "Tema claro" },
  { value: "dark", label: "Tema oscuro" },
  { value: "system", label: "Tema del sistema" },
];

/**
 * Light / dark / system switch of the admin panel (the public header has the one-button `ThemeSwitch`,
 * SPEC022 / D4 and D6). Three buttons instead of a Radix menu to ship almost no JS. The server HTML always
 * renders "system"; useSyncExternalStore swaps in the saved choice on the client without a hydration error.
 * The inline ThemeScript has already painted the right colours by then.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const theme = useSyncExternalStore(subscribeTheme, storedTheme, () => "system" as Theme);
  useThemeSync();

  return (
    <div role="group" aria-label="Tema de color" className={`inline-flex rounded-lg border bg-background p-0.5 ${className ?? ""}`}>
      {OPTIONS.map(({ value, label }) => (
        <button
          key={value}
          type="button"
          aria-label={label}
          aria-pressed={theme === value}
          title={label}
          onClick={() => chooseTheme(value)}
          className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-foreground aria-pressed:text-background aria-pressed:hover:text-background"
        >
          <ThemeIcon name={value} className="size-4" />
        </button>
      ))}
    </div>
  );
}
