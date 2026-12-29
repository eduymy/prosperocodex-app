import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { CACHE_TAGS } from "./cache-tags";
import type { DetectedEntry, UnrangedEntry } from "./radar-detected";
import { getSupabase } from "./supabase";

export type DetectedData = { ok: true; entries: DetectedEntry[] } | { ok: false };
export type UnrangedData = { ok: true; entries: UnrangedEntry[] } | { ok: false };

/**
 * SPEC017 / RF3 — Auto-detected, unverified tools valid for a normalized version ("9.00"). Same tag
 * and lifetime as the radar. Failures are returned (the page then shows only what is verified) and
 * cached for seconds.
 */
export async function getDetectedRadar(fw: string): Promise<DetectedData> {
  "use cache";
  cacheTag(CACHE_TAGS.radar, CACHE_TAGS.categories);
  try {
    const { data, error } = await getSupabase().rpc("radar_detected_for", { fw: Number(fw) });
    if (error) throw new Error("detected radar query failed");
    cacheLife("hours");
    return { ok: true, entries: (data ?? []) as DetectedEntry[] };
  } catch {
    cacheLife("seconds");
    return { ok: false };
  }
}

/** SPEC017 / D7 — Followed radar repos with no firmware range anywhere, whatever version is chosen. */
export async function getUnrangedRadar(): Promise<UnrangedData> {
  "use cache";
  cacheTag(CACHE_TAGS.radar, CACHE_TAGS.categories);
  try {
    const { data, error } = await getSupabase().rpc("radar_unranged");
    if (error) throw new Error("unranged radar query failed");
    cacheLife("hours");
    return { ok: true, entries: (data ?? []) as UnrangedEntry[] };
  } catch {
    // Retried after a minute. Not "seconds": that is never prerendered, and /firmware shows this without <Suspense>.
    cacheLife({ stale: 30, revalidate: 60, expire: 300 });
    return { ok: false };
  }
}
