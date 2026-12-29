import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { CACHE_TAGS } from "./cache-tags";
import { toChannelNames, type ChannelNameRow, type ChannelNames } from "./channel-names";
import { getSupabase } from "./supabase";

/**
 * SPEC009 / RF10 — Channel names of the videos of the search, with the anon client: one read for all the
 * results. Tagged like the alerts, which the panel invalidates when a channel is removed; new channels are
 * resolved by the workers, so it only lasts minutes. A failure gives no names (the search still works) and
 * is cached only for seconds.
 */
export async function getChannelNames(): Promise<ChannelNames> {
  "use cache";
  cacheTag(CACHE_TAGS.alerts);
  try {
    const { data, error } = await getSupabase().from("youtube_channels").select("channel_id, name");
    if (error) throw new Error("channels query failed");
    cacheLife("minutes");
    return toChannelNames((data ?? []) as ChannelNameRow[]);
  } catch {
    cacheLife("seconds");
    return {};
  }
}
