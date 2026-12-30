import Link from "next/link";
import { Button } from "@/components/ui/button";

export const REPO_TABS = [
  ["seguidos", "Seguidos"],
  ["pending", "Pendientes"],
  ["held", "En espera"],
  ["approved", "Aprobados"],
  ["ignored", "Ignorados"],
] as const;
export type RepoTab = (typeof REPO_TABS)[number][0];

export const REPO_TAB_TITLES: Record<RepoTab, string> = {
  seguidos: "Repos seguidos",
  pending: "Candidatos pendientes de revisar",
  held: "Candidatos en espera",
  approved: "Candidatos aprobados",
  ignored: "Candidatos ignorados",
};

/** SPEC020 — `?estado=` of /admin/repos; anything else is the tracked repos. */
export const repoTab = (value: string | string[] | undefined): RepoTab => {
  const v = Array.isArray(value) ? value[0] : value;
  return REPO_TABS.find(([tab]) => tab === v)?.[0] ?? "seguidos";
};

export function RepoTabs({ current }: { current: RepoTab }) {
  return (
    <nav aria-label="Filtrar por estado">
      <ul className="flex flex-wrap gap-2">
        {REPO_TABS.map(([tab, label]) => (
          <li key={tab}>
            <Button asChild variant={tab === current ? "default" : "outline"} size="sm">
              <Link href={`/admin/repos?estado=${tab}`} aria-current={tab === current ? "page" : undefined}>
                {label}
              </Link>
            </Button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
