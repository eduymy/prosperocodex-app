import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createGeminiEmbeddingProvider } from "./ai/embedding";
import { CACHE_TAGS } from "./cache-tags";
import { DEFAULT_STALE_DAYS, normalizeQuery, type SearchParams, type SearchRow } from "./search";
import { getSupabase } from "./supabase";

export type SearchData = { ok: true; rows: SearchRow[]; degraded: boolean; staleDays: number } | { ok: false };

/**
 * SPEC007 / RF6 — Embedding of a normalized query, cached by text (a repeated search costs no
 * provider call). Returns null when there is no key or the provider fails; that is cached only for
 * seconds so a transient failure does not stick. The key never leaves this function.
 */
export async function getQueryEmbedding(normalized: string): Promise<number[] | null> {
  "use cache";
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    cacheLife("minutes");
    return null;
  }
  try {
    const vector = await createGeminiEmbeddingProvider(apiKey).embedQuery(normalized);
    cacheLife("days");
    return vector;
  } catch {
    cacheLife("seconds");
    return null;
  }
}

/**
 * SPEC007 / RF6 — Hybrid search through `public.search_chunks` with the anon client. The search
 * settings tag (`search`) is shared with the admin panel. Without an embedding the function
 * searches by text only and the result is `degraded`. DB failures are returned, not thrown.
 */
export async function getSearchData({ q, fw, limit }: SearchParams): Promise<SearchData> {
  "use cache";
  cacheTag(CACHE_TAGS.search);
  try {
    const embedding = await getQueryEmbedding(normalizeQuery(q));
    const supabase = getSupabase();
    const [rpc, settings] = await Promise.all([
      supabase.rpc("search_chunks", {
        query_text: q,
        query_embedding: embedding === null ? null : `[${embedding.join(",")}]`,
        firmware: fw,
        result_limit: limit,
      }),
      supabase.from("search_settings").select("stale_warning_days").limit(1).maybeSingle(),
    ]);
    if (rpc.error || settings.error) throw new Error("search query failed");
    if (embedding === null) cacheLife("seconds");
    else cacheLife("minutes");
    return {
      ok: true,
      rows: (rpc.data ?? []) as SearchRow[],
      degraded: embedding === null,
      staleDays: settings.data?.stale_warning_days ?? DEFAULT_STALE_DAYS,
    };
  } catch {
    cacheLife("seconds");
    return { ok: false };
  }
}
