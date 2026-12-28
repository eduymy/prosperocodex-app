import "server-only";
import { connection } from "next/server";
import { checkHealth, type Health } from "./health";
import { getSupabase } from "./supabase";

/**
 * Request-time health check. Full detail (DB and runs): internal use only
 * (admin home, SPEC014/T2). The public /api/health exposes just `status`.
 */
export async function getHealth(): Promise<Health> {
  await connection(); // never prerender: health must reflect the current state
  try {
    return await checkHealth(getSupabase());
  } catch {
    return { db: "error", lastRun: null, lastFinished: null };
  }
}
