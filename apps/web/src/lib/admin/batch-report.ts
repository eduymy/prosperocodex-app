/**
 * SPEC030 / RF3 — The report of a batch travels in a short-lived cookie, like the drafts of the
 * settings forms: nothing of it goes in the URL but a nonce. Server only in practice (`node:zlib`).
 */
import { deflateRawSync, inflateRawSync } from "node:zlib";
import type { BatchReport } from "./candidate-batch";

export const REPORT_COOKIE = "admin_batch";
const MAX_ENCODED = 3800;

/** What any report has: the SPEC029 one travels the same way, in its own cookie. */
type Packed = { nonce: string; failed: unknown[]; keep?: unknown };

const pack = (report: Packed) => deflateRawSync(JSON.stringify(report)).toString("base64url");

/** Too big for a cookie: the form is not restored and only the first failures are named. */
export function encodeReport<R extends Packed = BatchReport>(report: R): string {
  const full = pack(report);
  if (full.length <= MAX_ENCODED) return full;
  return pack({ ...report, keep: undefined, failed: report.failed.slice(0, 25) });
}

export function decodeReport<R extends Packed = BatchReport>(raw: string | undefined, nonce: string | string[] | undefined): R | null {
  if (!raw || typeof nonce !== "string" || !nonce) return null;
  try {
    const report = JSON.parse(inflateRawSync(Buffer.from(raw, "base64url"), { maxOutputLength: 100_000 }).toString("utf8")) as R;
    return report && report.nonce === nonce && Array.isArray(report.failed) ? report : null;
  } catch {
    return null;
  }
}
