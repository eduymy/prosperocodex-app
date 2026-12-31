import type { LucideIcon } from "lucide-react";
import { alertTypeIcon } from "./alert-type-icons";
import type { CoverKind } from "./app-image";
import type { RepoCategory } from "./categories";
import { categoryIcon } from "./category-icons";

/** Icon of a generated cover: alert type (`alert`) → its `alertIcon` key; category → its `icon` key; else generic. */
export function coverIcon(
  kind: CoverKind,
  categories: Map<string, RepoCategory> | null,
  alert = false,
  alertIcon?: string | null,
): LucideIcon {
  if (alert) return alertTypeIcon(alertIcon);
  return categoryIcon(categories?.get(kind)?.icon);
}
