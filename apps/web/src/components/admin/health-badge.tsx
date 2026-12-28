import { AlertTriangle, CheckCircle2, XCircle, type LucideIcon } from "lucide-react";
import { TONE_CLASSES } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import type { StatusTone } from "@/lib/status";
import { cn } from "@/lib/utils";

export type HealthLevel = "ok" | "degraded" | "error";

const LEVELS: Record<HealthLevel, { tone: StatusTone; Icon: LucideIcon }> = {
  ok: { tone: "success", Icon: CheckCircle2 },
  degraded: { tone: "warning", Icon: AlertTriangle },
  error: { tone: "danger", Icon: XCircle },
};

/** Health badge of the admin home (SPEC014): icon + text + tone, never colour alone. */
export function HealthBadge({ level, label, className }: { level: HealthLevel; label: string; className?: string }) {
  const { tone, Icon } = LEVELS[level];
  return (
    <Badge className={cn(TONE_CLASSES[tone], className)}>
      <Icon aria-hidden />
      {label}
    </Badge>
  );
}
