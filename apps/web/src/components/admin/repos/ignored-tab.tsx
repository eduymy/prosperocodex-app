import { ApproveForm } from "@/components/admin/repos/approve-form";
import type { ListParams } from "@/components/admin/repos/candidate-data";
import { CandidateList } from "@/components/admin/repos/candidate-list";

/** SPEC006 / RF13 — Ignored candidates: they can still be approved. */
export function IgnoredTab({ params }: { params: ListParams }) {
  return (
    <CandidateList
      state="ignored"
      params={params}
      renderActions={(c, ctx) => (
        <div className="flex flex-col gap-3">
          <ApproveForm c={c} {...ctx} />
        </div>
      )}
    />
  );
}
