import { Syne } from "next/font/google";

/**
 * SPEC022 / RF5, RNF2: display face for the name and main headings, one self-hosted file (latin, 700).
 * Applied in `app/(public)/layout.tsx`, so only the public routes preload it. Use the `font-display` class,
 * always with `font-bold`.
 */
export const syne = Syne({
  variable: "--font-syne",
  subsets: ["latin"],
  weight: "700",
  adjustFontFallback: false,
  fallback: ["SyneFallback", "sans-serif"], // face in globals.css
});
