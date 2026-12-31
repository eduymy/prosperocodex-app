import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { ALERT_COLUMNS, ALERT_TYPE_COLUMNS, enabledTypes, type AlertRow, type AlertTypeRow } from "./alerts";
import { CACHE_TAGS } from "./cache-tags";
import { getSupabase } from "./supabase";

export type AlertsData =
  | { ok: true; rows: AlertRow[]; types: AlertTypeRow[]; ttlDays: number; lastBuildAt: string | null }
  | { ok: false };

/**
 * SPEC005 / RF12 — `active_alerts`, the enabled alert types (SPEC033) and the last successful `alerts-build` run. Alerts are
 * built every hour, so the read is cached for minutes. Failures are returned, not thrown, and
 * cached only for seconds.
 */
export async function getAlertsData(): Promise<AlertsData> {
  "use cache";
  cacheTag(CACHE_TAGS.alerts); // SPEC006 / RF19: the admin panel invalidates it
  try {
    const supabase = getSupabase();
    const [alerts, types, settings, run] = await Promise.all([
      supabase.from("active_alerts").select(ALERT_COLUMNS),
      supabase.from("alert_types").select(ALERT_TYPE_COLUMNS).eq("enabled", true),
      supabase.from("alert_settings").select("alert_ttl_days").maybeSingle(),
      supabase
        .from("ingestion_runs")
        .select("finished_at")
        .eq("job", "alerts-build")
        .eq("status", "success")
        .order("finished_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
    if (alerts.error || types.error || settings.error || run.error || settings.data === null) {
      throw new Error("alerts query failed");
    }
    cacheLife("minutes");
    return {
      ok: true,
      rows: (alerts.data ?? []) as unknown as AlertRow[],
      types: enabledTypes((types.data ?? []) as unknown as AlertTypeRow[]),
      ttlDays: settings.data.alert_ttl_days,
      lastBuildAt: run.data?.finished_at ?? null,
    };
  } catch {
    cacheLife("seconds");
    return { ok: false };
  }
}
