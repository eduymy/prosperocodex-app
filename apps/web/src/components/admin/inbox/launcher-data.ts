import { cache } from "react";
import { launcherView, type LaunchStatus } from "@/lib/admin/launcher";
import { getAdminSupabase } from "@/lib/admin/supabase";

/** SPEC024 / RF4 — One query per request, shared by the status line and the warnings. */
export const getLauncherView = cache(async () => {
  const supabase = await getAdminSupabase();
  const { data, error } = await supabase.rpc("admin_ingest_launch_status");
  return launcherView(error ? null : (data as LaunchStatus[]), new Date());
});
