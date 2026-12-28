import "server-only";
import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { decodeDraft, encodeDraft, formKey, type Draft, type DraftValues } from "./form-draft";

/**
 * SPEC020 / RF5 — What was typed in the form of a queue item that the server rejected. It travels in a
 * short-lived cookie (same encoding as the settings forms) scoped to the review screens.
 */
const COOKIE = "admin_queue_draft";
const NONCE = "queue";
const options = { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/admin/revisar" } as const;

/** `_try` tells two identical rejections apart, so the focus goes to the field every time. */
export async function keepQueueDraft(item: string, values: DraftValues, error: string, field?: string): Promise<void> {
  const draft = encodeDraft({ nonce: NONCE, form: formKey("queue", item), field, error, values: { ...values, _try: [randomUUID()] } });
  (await cookies()).set(COOKIE, draft, { ...options, maxAge: 120 });
}

export async function clearQueueDraft(): Promise<void> {
  (await cookies()).set(COOKIE, "", { ...options, maxAge: 0 });
}

export async function readQueueDraft(item: string): Promise<Draft | null> {
  const draft = decodeDraft((await cookies()).get(COOKIE)?.value, NONCE);
  return draft?.form === formKey("queue", item) ? draft : null;
}
