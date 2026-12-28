import { AlertTriangle, Bug, Cpu, Globe, PlayCircle, Sparkles, Tag, Wrench, type LucideIcon } from "lucide-react";
import type { AlertType } from "./alerts";
import { isAlertCoverKind, type CoverKind } from "./app-image";
import type { RepoCategory } from "./categories";
import { categoryIcon, GENERIC_CATEGORY_ICON } from "./category-icons";

const ALERT_COVER_ICON: Record<AlertType, LucideIcon> = {
  exploit: Bug,
  warning: AlertTriangle,
  firmware: Cpu,
  patch: Wrench,
  dns: Globe,
  new_app: Sparkles,
  release: Tag,
  video: PlayCircle,
};

/** Icon of a generated cover: alert type (`alert`) → fixed; category → its `icon` key through the closed list; else generic. */
export function coverIcon(kind: CoverKind, categories: Map<string, RepoCategory> | null, alert = false): LucideIcon {
  if (alert) return isAlertCoverKind(kind) ? ALERT_COVER_ICON[kind] : GENERIC_CATEGORY_ICON;
  return categoryIcon(categories?.get(kind)?.icon);
}
