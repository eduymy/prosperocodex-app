import { firmwarePath, normalizeVersion } from "./radar";

/**
 * Path the proxy rewrites invalid versions to. No route matches it, so Next serves its
 * not-found page with a real 404 status.
 */
export const NOT_FOUND_PATH = "/firmware-no-valido";

export type FirmwareRouteDecision =
  | { action: "next" }
  | { action: "redirect"; location: string }
  | { action: "not_found" };

/**
 * SPEC004 / RF6 — Decides, before rendering, what `/firmware/<raw>` should do. The page itself
 * is served from a prerendered shell, so statuses decided while streaming would arrive as 200.
 */
export function decideFirmwareRoute(pathname: string): FirmwareRouteDecision {
  const prefix = "/firmware/";
  if (!pathname.startsWith(prefix)) return { action: "next" };
  let raw: string;
  try {
    raw = decodeURIComponent(pathname.slice(prefix.length));
  } catch {
    return { action: "not_found" }; // malformed percent-encoding
  }
  const fw = normalizeVersion(raw);
  if (fw === null) return { action: "not_found" };
  if (fw !== raw) return { action: "redirect", location: firmwarePath(fw) };
  return { action: "next" };
}
