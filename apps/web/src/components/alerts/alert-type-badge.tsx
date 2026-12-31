import { createElement } from "react";
import { TONE_CLASSES } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { alertTone, alertTypeIcon } from "@/lib/alert-type-icons";
import { cn } from "@/lib/utils";

type Props = {
  /** Keys of `alert_types`; an unknown one falls back to the generic icon or the neutral tone. */
  icon: string | null;
  tone: string | null;
  label: string;
  className?: string;
};

/** The one badge of the alert types: icon + label + tone, all from the database (SPEC033), never colour alone. */
export function AlertTypeBadge({ icon, tone, label, className }: Props) {
  return (
    <Badge className={cn(TONE_CLASSES[alertTone(tone)], className)}>
      {createElement(alertTypeIcon(icon), { "aria-hidden": true })}
      {label}
    </Badge>
  );
}
