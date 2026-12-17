import { AlertTriangle, Archive, Ban, CheckCircle2, CircleDashed, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { MATRIX_STATUS, VALIDITY_STATUS, type MatrixStatus, type StatusTone, type ValidityStatus } from "@/lib/status";

export const TONE_CLASSES: Record<StatusTone, string> = {
  success: "bg-success text-success-foreground",
  warning: "bg-warning text-warning-foreground",
  neutral: "bg-secondary text-secondary-foreground",
  danger: "border-destructive bg-background text-destructive",
};

const ICONS: Record<ValidityStatus | MatrixStatus, LucideIcon> = {
  active: CheckCircle2,
  deprecated: Archive,
  warning: AlertTriangle,
  works: CheckCircle2,
  partial: CircleDashed,
  patched: Ban,
};

type Props = { className?: string; label?: string } & (
  | { kind: "validity"; status: ValidityStatus }
  | { kind: "matrix"; status: MatrixStatus }
);

/**
 * The one badge for content validity (`active | deprecated | warning`) and for the firmware matrix
 * (`works | partial | patched`): icon + text + tone, never colour alone. `label` overrides the text
 * (for example "Desfasada" on a warning).
 */
export function StatusBadge({ kind, status, label, className }: Props) {
  const { label: text, tone } = kind === "validity" ? VALIDITY_STATUS[status] : MATRIX_STATUS[status];
  const Icon = ICONS[status];
  return (
    <Badge className={cn(TONE_CLASSES[tone], className)}>
      <Icon aria-hidden />
      {label ?? text}
    </Badge>
  );
}
