import "server-only";
import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { DRAFT_COOKIE, draftValues, encodeDraft, fieldId } from "@/lib/admin/form-draft";

/**
 * SPEC020 / T8 — A rejected settings form: keeps what was typed in a cookie and comes back to the page,
 * scrolled to the field, with the message in `?error=`. No "use server": it is not an action.
 */
export async function rejectForm(path: string, key: string, form: FormData, error: string, field?: string): Promise<never> {
  const nonce = randomUUID().slice(0, 8);
  const draft = encodeDraft({ nonce, form: key, field, error, values: draftValues(form) });
  (await cookies()).set(DRAFT_COOKIE, draft, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/admin/ajustes",
    maxAge: 300,
  });
  // Messages can quote what was typed: keep the URL short.
  const params = new URLSearchParams({ error: error.slice(0, 300), intento: nonce });
  redirect(`${path}?${params}#${fieldId(key, field ?? "form")}`);
}
