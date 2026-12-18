import {
  AlertTriangle,
  Bug,
  Cpu,
  Gamepad2,
  Globe,
  Network,
  Package,
  Palette,
  PlayCircle,
  Rocket,
  Sparkles,
  Tag,
  Terminal,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { COVER_HUE, type CoverKind } from "@/lib/app-image";
import { cn } from "@/lib/utils";

const ICONS: Record<CoverKind, LucideIcon> = {
  hen: Cpu,
  exploit: Bug,
  payload: Package,
  "game-manager": Gamepad2,
  emulator: Rocket,
  themes: Palette,
  network: Network,
  tools: Terminal,
  warning: AlertTriangle,
  firmware: Cpu,
  patch: Wrench,
  dns: Globe,
  new_app: Sparkles,
  release: Tag,
  video: PlayCircle,
};

/**
 * Generated cover: category gradient (hue per kind, lightness per theme), category icon and the app name.
 * Server component, CSS only (no network, no JS). It fills its container, which sets the aspect ratio.
 * Decorative at the root: the name is real text, so the cover reads as "<name>" (no extra alt).
 * `iconOnly` (a 40 px thumbnail, where a name would be unreadable): icon alone, hidden from assistive
 * technology because the name is next to it in the row.
 */
export function AppCover({
  category,
  name,
  iconOnly = false,
  className,
}: {
  category: CoverKind;
  name: string;
  iconOnly?: boolean;
  className?: string;
}) {
  const Icon = ICONS[category];
  const style = { "--cover-hue": COVER_HUE[category] } as React.CSSProperties;
  if (iconOnly) {
    return (
      <div aria-hidden className={cn("app-cover relative flex size-full items-center justify-center overflow-hidden text-foreground", className)} style={style}>
        <Icon className="size-1/2 opacity-70" />
      </div>
    );
  }
  return (
    <div className={cn("app-cover @container relative size-full overflow-hidden p-3 text-foreground", className)} style={style}>
      {/* Icon beside the name when the box is wide; stacked and centred when it is a narrow column. */}
      <div className="flex size-full flex-col items-center justify-center gap-1 text-center @min-[9rem]:flex-row @min-[9rem]:gap-3 @min-[9rem]:text-left">
        <Icon aria-hidden className="size-8 shrink-0 opacity-70 @min-[16rem]:size-10" />
        <span className="line-clamp-2 min-w-0 break-words text-sm font-semibold leading-tight @max-[9rem]:text-xs @min-[16rem]:text-base">{name}</span>
      </div>
    </div>
  );
}
