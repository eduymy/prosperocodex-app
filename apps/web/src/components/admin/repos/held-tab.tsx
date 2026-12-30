import { BatchList } from "@/components/admin/repos/batch-list";
import type { ListParams } from "@/components/admin/repos/candidate-data";

/** SPEC030 / RF2 — Candidates that wait (few stars, possible lure, no data yet). */
export function HeldTab({ params }: { params: ListParams }) {
  return <BatchList state="held" params={params} />;
}
