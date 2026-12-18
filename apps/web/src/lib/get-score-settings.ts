import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { CACHE_TAGS } from "./cache-tags";
import { SCORE_SETTINGS_COLUMNS, type ScoreSettings } from "./score-explainer";
import { getSupabase } from "./supabase";

export type ScoreSettingsResult = { ok: true; settings: ScoreSettings } | { ok: false };

/** SPEC013 / RF2 — Weights of the activity score, read from `score_settings` (never hardcoded). Same tag as the ranking. */
export async function getScoreSettings(): Promise<ScoreSettingsResult> {
  "use cache";
  cacheTag(CACHE_TAGS.ranking); // the admin panel invalidates it when the weights change
  try {
    const { data, error } = await getSupabase().from("score_settings").select(SCORE_SETTINGS_COLUMNS).eq("id", 1).maybeSingle();
    if (error || !data) throw new Error("score settings query failed");
    cacheLife("hours");
    return { ok: true, settings: data as unknown as ScoreSettings };
  } catch {
    cacheLife("seconds");
    return { ok: false };
  }
}
