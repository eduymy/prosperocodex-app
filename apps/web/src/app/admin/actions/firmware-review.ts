"use server";

import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { encodeReport } from "@/lib/admin/batch-report";
import {
  latestChangedText,
  LATEST_CHANGED_CODE,
  parseKeep,
  readKeepRows,
  UNDO_KEEP_ERRORS,
  type KeepReport,
  type KeepRow,
} from "@/lib/admin/firmware-review";
import { queuePath, UNSUPPORTED_SLUG } from "@/lib/admin/review";
import { parseUuid, text } from "@/lib/admin/validation";
import { adminClient, dbError } from "./shared";

/**
 * SPEC029 / RF2 — "Sigue sin soporte" in a batch and its undo. Nothing here touches the matrix or the public
 * web, so no cache tag is updated.
 */

const PATH = queuePath(UNSUPPORTED_SLUG);
const COOKIE = "admin_firmware_batch";

/** Comes back to the list with the report in a cookie (`?lote=`). */
async function reportBack(report: Omit<KeepReport, "nonce">): Promise<never> {
  const nonce = randomUUID().slice(0, 8);
  (await cookies()).set(COOKIE, encodeReport({ nonce, ...report }), {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: PATH,
    maxAge: 600,
  });
  redirect(`${PATH}?lote=${nonce}#lote`);
}

export async function keepFirmware(form: FormData) {
  const supabase = await adminClient();
  const selected = form.getAll("item").filter((v): v is string => typeof v === "string");
  const rejected = (error: string, keep?: KeepReport["keep"]) =>
    reportBack({ action: "keep", done: 0, batchId: null, failed: [], error, keep });
  // Only the button of the bar sends `op`: an implicit submission (Enter) saves nothing.
  if (text(form, "op") !== "keep") return rejected("No se ha guardado nada: para marcar, pulsa «Sigue sin soporte».", { selected: selected.slice(0, 100) });
  const parsed = parseKeep(form);
  if (!parsed.ok) return rejected(parsed.error, { selected: selected.slice(0, 100) });
  const { data, error } = await supabase.rpc("admin_keep_firmware_batch", { seen_firmware: parsed.value.seen, items: parsed.value.items });
  if (error?.code === LATEST_CHANGED_CODE) {
    const info = await supabase.from("firmware_info").select("latest_firmware").maybeSingle();
    // Nothing stays ticked: with another firmware it is another question.
    return rejected(latestChangedText((info.data as { latest_firmware: number } | null)?.latest_firmware ?? null));
  }
  const message = dbError(error);
  if (message) return rejected(message, { selected });
  const rows = (data ?? []) as KeepRow[];
  const result = readKeepRows("keep", rows);
  // One whose maximum changed is a new question: it does not come back ticked.
  const changed = new Set(rows.filter((r) => r.result === "changed").map((r) => r.entry_id));
  return reportBack({ action: "keep", ...result, ...(result.failed.length > 0 && { keep: { selected: selected.filter((id) => !changed.has(id)) } }) });
}

export async function undoKeepFirmware(form: FormData) {
  const supabase = await adminClient();
  const batch = parseUuid(form, "batch");
  if (!batch.ok) return reportBack({ action: "undo", done: 0, batchId: null, failed: [], error: batch.error });
  const { data, error } = await supabase.rpc("admin_undo_firmware_batch", { batch: batch.value });
  const known = error?.code ? UNDO_KEEP_ERRORS[error.code] : undefined;
  const message = known ?? dbError(error);
  // Any other failure can be retried: the report keeps the batch, or its button would be lost.
  if (message) return reportBack({ action: "undo", done: 0, batchId: known ? null : batch.value, failed: [], error: message });
  return reportBack({ action: "undo", ...readKeepRows("undo", (data ?? []) as KeepRow[]), batchId: null });
}
