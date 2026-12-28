import "server-only";
import { cookies } from "next/headers";
import { decodeDraft, DRAFT_COOKIE, type Draft } from "@/lib/admin/form-draft";

/** The rejected form of this page load, if `?intento=` matches the cookie. */
export async function readDraft(searchParams: Promise<Record<string, string | string[] | undefined>>): Promise<Draft | null> {
  const { intento } = await searchParams;
  if (typeof intento !== "string") return null;
  return decodeDraft((await cookies()).get(DRAFT_COOKIE)?.value, intento);
}
