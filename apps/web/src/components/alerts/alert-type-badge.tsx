import {
  AlertTriangle,
  Bug,
  Cpu,
  Globe,
  PlayCircle,
  Sparkles,
  Tag,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { TONE_CLASSES } from "@/components/status-badge";
import { ALERT_TONE } from "@/lib/alerts-layout";
import type { AlertType } from "@/lib/alerts";
import { cn } from "@/lib/utils";

const ICONS: Record<AlertType, LucideIcon> = {
  warning: AlertTriangle,
  firmware: Cpu,
  patch: Wrench,
  exploit: Bug,
  dns: Globe,
  new_app: Sparkles,
  release: Tag,
  video: PlayCircle,
};

/** The one badge for the 8 alert types: icon + label (from the database) + tone, never colour alone. */
export function AlertTypeBadge({ type, label, className }: { type: AlertType; label: string; className?: string }) {
  const Icon = ICONS[type];
  return (
    <Badge className={cn(TONE_CLASSES[ALERT_TONE[type]], className)}>
      <Icon aria-hidden />
      {label}
    </Badge>
  );
}
