/**
 * SPEC022 / RF1: the eye of the storm (32x32 viewBox). Shared by <Logo> and checked against the icon files
 * in `src/app` (logo.test.ts). Gaps between rings are >= 2.3 units, so they stay apart at 16 px.
 */
export const LOGO_STROKE = 3.5;
export const LOGO_ARCS = [
  "M27.43 9.4A13.2 13.2 0 1 0 28.86 18.97", // outer ring
  "M9.59 19.7A7.4 7.4 0 1 0 14.08 8.85", // inner ring
] as const;
export const LOGO_DOT_RADIUS = 2.6;
