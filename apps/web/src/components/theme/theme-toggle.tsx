"use client";

import { useEffect, useSyncExternalStore, type ReactNode } from "react";

type Theme = "light" | "dark" | "system";
// Inline copies of the lucide Sun / Moon / Monitor shapes: importing lucide-react here put its icon
// runtime (~4 KB gzip) in the first load of every public page.
const OPTIONS: { value: Theme; label: string; icon: ReactNode }[] = [
  {
    value: "light",
    label: "Tema claro",
    icon: (
      <>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
      </>
    ),
  },
  {
    value: "dark",
    label: "Tema oscuro",
    icon: <path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401" />,
  },
  {
    value: "system",
    label: "Tema del sistema",
    icon: (
      <>
        <rect width="20" height="14" x="2" y="3" rx="2" />
        <path d="M8 21h8M12 17v4" />
      </>
    ),
  },
];

function stored(): Theme {
  try {
    const t = localStorage.getItem("theme");
    return t === "light" || t === "dark" ? t : "system";
  } catch {
    return "system";
  }
}

function apply(theme: Theme) {
  const dark = theme === "dark" || (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
}

const listeners = new Set<() => void>();
const subscribe = (notify: () => void) => {
  listeners.add(notify);
  window.addEventListener("storage", notify);
  return () => {
    listeners.delete(notify);
    window.removeEventListener("storage", notify);
  };
};

/**
 * Manual light / dark / system switch, three buttons instead of a Radix menu so the root layout
 * (every page) ships almost no JS. The server HTML always renders "system"; useSyncExternalStore
 * swaps in the saved choice on the client without a hydration error. The inline ThemeScript has
 * already painted the right colours by then.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const theme = useSyncExternalStore(subscribe, stored, () => "system" as Theme);

  // Re-applies the theme (React clears <html> attributes on the dev remount) and follows the OS while on "system".
  useEffect(() => {
    apply(stored());
    const media = matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => stored() === "system" && apply("system");
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  function choose(value: Theme) {
    try {
      localStorage.setItem("theme", value);
    } catch {}
    apply(value);
    listeners.forEach((l) => l());
  }

  return (
    <div role="group" aria-label="Tema de color" className={`inline-flex rounded-lg border bg-background p-0.5 ${className ?? ""}`}>
      {OPTIONS.map(({ value, label, icon }) => (
        <button
          key={value}
          type="button"
          aria-label={label}
          aria-pressed={theme === value}
          title={label}
          onClick={() => choose(value)}
          className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-foreground aria-pressed:text-background aria-pressed:hover:text-background"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="size-4"
            aria-hidden
          >
            {icon}
          </svg>
        </button>
      ))}
    </div>
  );
}
