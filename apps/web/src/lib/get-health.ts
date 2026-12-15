import "server-only";
import { connection } from "next/server";
import { checkHealth, type Health } from "./health";
import { getSupabase } from "./supabase";

/** Request-time health check shared by /api/health and the home page. */
export async function getHealth(): Promise<Health> {
  await connection(); // never prerender: health must reflect the current state
  try {
    return await checkHealth(getSupabase());
  } catch {
    return { db: "error", lastRun: null };
  }
}
