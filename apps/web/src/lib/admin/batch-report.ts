/**
 * SPEC030 / RF3 — The report of a batch travels in a short-lived cookie, like the drafts of the
 * settings forms: nothing of it goes in the URL but a nonce. Server only in practice (`node:zlib`).
 */
import { deflateRawSync, inflateRawSync } from "node:zlib";
import type { BatchReport } from "./candidate-batch";

export const REPORT_COOKIE = "admin_batch";
const MAX_ENCODED = 3800;

const pack = (report: BatchReport) => deflateRawSync(JSON.stringify(report)).toString("base64url");

/** Too big for a cookie: the form is not restored and only the first failures are named. */
export function encodeReport(report: BatchReport): string {
  const full = pack(report);
  if (full.length <= MAX_ENCODED) return full;
  return pack({ ...report, keep: undefined, failed: report.failed.slice(0, 25) });
}

export function decodeReport(raw: string | undefined, nonce: string | string[] | undefined): BatchReport | null {
  if (!raw || typeof nonce !== "string" || !nonce) return null;
  try {
    const report = JSON.parse(inflateRawSync(Buffer.from(raw, "base64url"), { maxOutputLength: 100_000 }).toString("utf8")) as BatchReport;
    return report && report.nonce === nonce && Array.isArray(report.failed) ? report : null;
  } catch {
    return null;
  }
}
