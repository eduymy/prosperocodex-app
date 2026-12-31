import { createElement } from "react";
import { coverHue, type CoverKind } from "@/lib/app-image";
import { categoryMap } from "@/lib/categories";
import { coverIcon } from "@/lib/cover-icon";
import { getCategories } from "@/lib/get-categories";
import { cn } from "@/lib/utils";

/**
 * Generated cover: gradient (hue of the category or alert type, lightness per theme), icon and the app name.
 * Server component, CSS only (no network, no JS). It fills its container, which sets the aspect ratio.
 * Hue and icon of a category come from `repo_categories` (cached `getCategories`, SPEC016); if that fails,
 * the cover is generic. Decorative at the root: the name is real text, so the cover reads as "<name>" (no extra alt).
 * `iconOnly` (a 40 px thumbnail, where a name would be unreadable): icon alone, hidden from assistive
 * technology because the name is next to it in the row.
 */
export async function AppCover({
  category,
  alert = false,
  icon: alertIcon,
  name,
  iconOnly = false,
  className,
}: {
  category: CoverKind;
  /** `category` is an alert type, not a category slug. */
  alert?: boolean;
  /** Icon key of the alert type. */
  icon?: string | null;
  name: string;
  iconOnly?: boolean;
  className?: string;
}) {
  let categories: ReturnType<typeof categoryMap> | null = null;
  if (!alert) {
    const result = await getCategories();
    categories = result.ok ? categoryMap(result.categories) : null;
  }
  const icon = coverIcon(category, categories, alert, alertIcon); // createElement: the icon is data, not a component defined here
  const style = { "--cover-hue": coverHue(category, categories, alert) } as React.CSSProperties;
  if (iconOnly) {
    return (
      <div aria-hidden className={cn("app-cover relative flex size-full items-center justify-center overflow-hidden text-foreground", className)} style={style}>
        {createElement(icon, { className: "size-1/2 opacity-70" })}
      </div>
    );
  }
  return (
    <div className={cn("app-cover @container relative size-full overflow-hidden p-3 text-foreground", className)} style={style}>
      {/* Icon beside the name when the box is wide; stacked and centred when it is a narrow column. */}
      <div className="flex size-full flex-col items-center justify-center gap-1 text-center @min-[9rem]:flex-row @min-[9rem]:gap-3 @min-[9rem]:text-left">
        {createElement(icon, { "aria-hidden": true, className: "size-8 shrink-0 opacity-70 @min-[16rem]:size-10" })}
        <span className="line-clamp-2 min-w-0 break-words text-sm font-semibold leading-tight @max-[9rem]:text-xs @min-[16rem]:text-base">{name}</span>
      </div>
    </div>
  );
}
