import "server-only";
import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";

function env() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("SUPABASE_URL and SUPABASE_ANON_KEY must be set");
  return { url, key };
}

/**
 * SPEC006 / RF1 — Supabase client with the signed-in user's session (cookies), so every query
 * and write goes through RLS as that user. One client per request. The anon key is the only
 * key: the service_role key never reaches apps/web.
 */
export async function getAdminSupabase(): Promise<SupabaseClient> {
  const { url, key } = env();
  const store = await cookies();
  return createServerClient(url, key, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (toSet) => {
        try {
          for (const { name, value, options } of toSet) store.set(name, value, options);
        } catch {
          // Server Components cannot set cookies: the proxy refreshes the session instead.
        }
      },
    },
  });
}

export { env as supabaseEnv };
