import "server-only";
import { connection } from "next/server";
import type { AdminAccess } from "./access";
import { getAdminSupabase } from "./supabase";

/**
 * SPEC006 / RF2 — Who is asking: anonymous, signed in without admin rights, or admin.
 * Read on every request (never cached): removing a row from admin_users takes effect at once.
 */
export async function getAdminAccess(): Promise<AdminAccess> {
  await connection();
  const supabase = await getAdminSupabase();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return { status: "anonymous" };
  const email = data.user.email ?? "";
  const { data: isAdmin, error: rpcError } = await supabase.rpc("is_admin");
  if (rpcError || isAdmin !== true) return { status: "forbidden", email };
  return { status: "admin", email, id: data.user.id };
}
