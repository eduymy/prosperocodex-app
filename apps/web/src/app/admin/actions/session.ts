"use server";

import { redirect } from "next/navigation";
import { safeNext } from "@/lib/admin/access";
import { getAdminSupabase } from "@/lib/admin/supabase";
import { text } from "@/lib/admin/validation";

/**
 * SPEC006 / RF11 — Server actions of the admin panel (session). Every action checks the session (and the
 * database checks again through RLS), validates the form, writes with the user's client and
 * comes back to the page with a message in `?ok=` / `?error=`, so forms work without JS.
 */

// ---- session (RF1) ---------------------------------------------------------------------------

export async function login(form: FormData) {
  const next = safeNext(text(form, "next"));
  const email = text(form, "email");
  const password = typeof form.get("password") === "string" ? (form.get("password") as string) : "";
  const supabase = await getAdminSupabase();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    // Generic message: never say whether the email or the password is wrong.
    redirect(`/admin/login?error=1&next=${encodeURIComponent(next)}`);
  }
  redirect(next);
}

export async function logout() {
  const supabase = await getAdminSupabase();
  await supabase.auth.signOut();
  redirect("/admin/login");
}
