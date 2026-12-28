/** Theme choice saved in `localStorage.theme`. Shared by the public switch, the panel switch and `ThemeScript`. */
export const THEME_KEY = "theme";

export type Theme = "light" | "dark" | "system";

/** Anything that is not an explicit light or dark choice (nothing saved, "system", junk) follows the OS. */
export function parseTheme(value: string | null): Theme {
  return value === "light" || value === "dark" ? value : "system";
}

export function isDark(theme: Theme, systemDark: boolean): boolean {
  return theme === "system" ? systemDark : theme === "dark";
}

/** What the one-button switch saves: the opposite of what is on screen (SPEC022 / D4). */
export function oppositeTheme(dark: boolean): "light" | "dark" {
  return dark ? "light" : "dark";
}
