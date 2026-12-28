import { Suspense } from "react";
import { Flash } from "@/components/admin/flash";
import { AdminGate } from "@/components/admin/gate";
import { ApprovedTab } from "@/components/admin/repos/approved-tab";
import { IgnoredTab } from "@/components/admin/repos/ignored-tab";
import { PendingTab } from "@/components/admin/repos/pending-tab";
import { REPO_TAB_TITLES, RepoTabs, repoTab } from "@/components/admin/repos/repo-tabs";
import { TrackedTab } from "@/components/admin/repos/tracked-tab";

async function Repos({ searchParams }: { searchParams: PageProps<"/admin/repos">["searchParams"] }) {
  const params = await searchParams;
  const tab = repoTab(params.estado);
  return (
    <>
      <RepoTabs current={tab} />
      <h2 className="text-lg font-semibold">{REPO_TAB_TITLES[tab]}</h2>
      {tab === "seguidos" && <TrackedTab />}
      {tab === "pending" && <PendingTab params={params} />}
      {tab === "approved" && <ApprovedTab params={params} />}
      {tab === "ignored" && <IgnoredTab params={params} />}
    </>
  );
}

/** SPEC006 / RF13–RF14 and SPEC020 / RF1 — Tracked repos and the candidates of each state. */
export default function ReposPage({ searchParams }: PageProps<"/admin/repos">) {
  return (
    <>
      <h1 className="text-2xl font-semibold">Repos</h1>
      <Suspense fallback={null}>
        <Flash searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Cargando…</p>}>
        <AdminGate>{() => <Repos searchParams={searchParams} />}</AdminGate>
      </Suspense>
    </>
  );
}
