import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { CACHE_TAGS } from "./cache-tags";
import type { FirmwareInfo, FirmwareRange, RadarEntry, Signal } from "./radar";
import { buildOverview, type Overview, type OverviewEntry } from "./radar-overview";
import { getSupabase } from "./supabase";

export type RadarData =
  | {
      ok: true;
      info: FirmwareInfo | null;
      ranges: FirmwareRange[];
      entries: RadarEntry[];
      signals: Signal[];
    }
  | { ok: false };

/**
 * SPEC004 / RF7 — Radar data for a normalized version ("13.60"), or only the matrix info and
 * ranges (for the selector) when `fw` is null. The version is the cache key. Failures are
 * returned, not thrown, and cached only for seconds.
 */
export async function getRadarData(fw: string | null): Promise<RadarData> {
  "use cache";
  // SPEC006 / RF19 (edited from the panel in SPEC011); categories give the groups (SPEC023).
  cacheTag(CACHE_TAGS.radar, CACHE_TAGS.categories);
  try {
    const supabase = getSupabase();
    const [info, ranges, entries, signals] = await Promise.all([
      supabase
        .from("firmware_info")
        .select("latest_firmware, latest_source_url, latest_verified_at, stale_after_days")
        .maybeSingle(),
      supabase.from("firmware_compat").select("firmware_min, firmware_max"),
      fw === null
        ? Promise.resolve({ data: [], error: null })
        : supabase.rpc("radar_verified", { fw: Number(fw) }),
      fw === null
        ? Promise.resolve({ data: [], error: null })
        : supabase
            .from("firmware_signals")
            .select("entry_id, repo, title, source_url, published_at, firmware_min, firmware_max"),
    ]);
    if (info.error || ranges.error || entries.error || signals.error) {
      throw new Error("radar query failed");
    }
    cacheLife("hours");
    return {
      ok: true,
      info: info.data as FirmwareInfo | null,
      ranges: (ranges.data ?? []) as FirmwareRange[],
      entries: (entries.data ?? []) as RadarEntry[],
      signals: (signals.data ?? []) as Signal[],
    };
  } catch {
    cacheLife("seconds");
    return { ok: false };
  }
}

/**
 * SPEC009 — Last published firmware (`firmware_info`), from the radar loader and its cache. Null when
 * there is no data or it fails.
 */
export async function getLatestFirmware(): Promise<number | null> {
  const data = await getRadarData(null);
  return data.ok && data.info ? Number(data.info.latest_firmware) : null;
}

export type RadarOverviewData =
  | { ok: true; info: FirmwareInfo; overview: Overview }
  | { ok: false };

/**
 * SPEC013 / RF3 — Summary of the whole verified matrix for `/firmware`: tools covering each version.
 * Same tag as the radar, so the panel invalidates both. Failures are returned and cached for seconds.
 */
export async function getRadarOverview(): Promise<RadarOverviewData> {
  "use cache";
  cacheTag(CACHE_TAGS.radar);
  try {
    const supabase = getSupabase();
    const [info, entries] = await Promise.all([
      supabase
        .from("firmware_info")
        .select("latest_firmware, latest_source_url, latest_verified_at, stale_after_days")
        .maybeSingle(),
      supabase.from("firmware_compat").select("id, name, firmware_min, firmware_max, state, verified_at"),
    ]);
    if (info.error || entries.error || info.data === null) throw new Error("overview query failed");
    cacheLife("hours");
    const data = info.data as FirmwareInfo;
    return { ok: true, info: data, overview: buildOverview((entries.data ?? []) as OverviewEntry[], data.latest_firmware) };
  } catch {
    cacheLife("seconds");
    return { ok: false };
  }
}
