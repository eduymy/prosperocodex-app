import Link from "next/link";
import { AlertTypeBadge } from "@/components/alerts/alert-type-badge";
import { AppImage } from "@/components/app-image";
import { alertFirmware, formatAge, type Alert } from "@/lib/alerts";
import type { AlertUnit } from "@/lib/alerts-groups";
import { resolveAppImage } from "@/lib/app-image";
import { cn } from "@/lib/utils";

/** Pieces shared by the cards, rows and groups of alerts (SPEC026). All server components. */

export const imageInput = (a: Alert) =>
  ({ name: a.source, category: a.type, alert: true, icon: a.icon, url: a.url, imageUrl: a.imageUrl }) as const;

const focusRing = "outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function TodayMark({ className }: { className?: string }) {
  return (
    <span className={cn("inline-block rounded-full bg-brand-accent px-2.5 text-xs leading-5 font-bold text-brand-accent-foreground", className)}>
      Hoy
    </span>
  );
}

/** In the list by days, the alerts that are also among the featured cards (D3). */
export function FeaturedMark() {
  return (
    <span className="inline-block rounded-full bg-action px-2.5 text-xs leading-5 font-bold text-action-foreground">Destacada</span>
  );
}

/** "hace 5 horas", "Firmware 14.42". The firmware link sits above the stretched title link. */
export function When({ alert, now, className }: { alert: Alert; now: Date; className?: string }) {
  const fw = alertFirmware(alert);
  return (
    <span className={cn("flex flex-wrap items-center gap-x-2", className)}>
      <time dateTime={alert.publishedAt}>{formatAge(alert.publishedAt, now)}</time>
      {fw && (
        <span>
          Firmware{" "}
          <Link href={fw.href} className={cn("relative z-10 -my-1 inline-block rounded-sm py-1 font-mono underline underline-offset-2", focusRing)}>
            {fw.text}
          </Link>
        </span>
      )}
    </span>
  );
}

/** The source link, stretched over its closest positioned ancestor: never put a `<details>` inside it. */
export function StretchedTitle({ alert, className }: { alert: Alert; className?: string }) {
  return (
    <p className={cn("leading-snug font-semibold", className)}>
      <a
        href={alert.url}
        rel="noopener noreferrer"
        className="outline-none after:absolute after:inset-0 after:rounded-xl after:content-[''] hover:underline hover:underline-offset-4 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring"
      >
        {alert.title}
      </a>
    </p>
  );
}

/**
 * Thumbnail beside the title. On a phone everything under the title takes the full width, so the lines of
 * the sentence hold as much as they can (SPEC035); from `sm` it stays beside the thumbnail.
 */
export const THUMB_GRID = "grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-1";
export const BESIDE_THUMB = "col-start-2 min-w-0 max-sm:self-center";
export const UNDER_THUMB = "col-span-full min-w-0";

/**
 * What the alert is, under its title (SPEC035); nothing without a sentence. Three lines on a phone (RNF4), except
 * when the text is so enlarged that three lines would hide most of it: the container is measured in `rem` (1.4.4).
 */
export function AlertSummary({ text, className }: { text: string | null; className?: string }) {
  if (!text) return null;
  return (
    <p className={cn("max-w-full text-[0.8125rem] leading-snug wrap-anywhere text-muted-foreground max-sm:@min-[14rem]:line-clamp-3", className)}>
      {text}
    </p>
  );
}

const BADGE = "h-auto min-h-5 max-w-full shrink py-0.5 text-left whitespace-normal";

export function TypeBadge({ alert }: { alert: Alert }) {
  return <AlertTypeBadge icon={alert.icon} tone={alert.tone} label={alert.label} className={BADGE} />;
}

/** Badge of the alert in view plus, for a group of releases with risk warnings, how many (D4). */
export function UnitBadges({ unit }: { unit: AlertUnit }) {
  const [latest] = unit.items;
  const riskCount = unit.kind === "releases" ? unit.riskCount : 0;
  const risk = riskCount > 0 ? unit.items.find((a) => a.type === "warning") : undefined;
  if (!risk) return <TypeBadge alert={latest} />;
  return (
    <>
      {latest.type !== "warning" && <TypeBadge alert={latest} />}
      <AlertTypeBadge icon={risk.icon} tone={risk.tone} label={`${risk.label}: ${riskCount} de ${unit.items.length}`} className={BADGE} />
    </>
  );
}

/** Only a video thumbnail has the pixels to grow in the first alert of the home page. */
export const hasVideoThumb = (a: Alert) => resolveAppImage(imageInput(a)).kind === "video";

/** Small thumbnail next to a title, so decorative: 16/9 for videos, a square for the rest. `lead` grows a video from `md`. */
export function Thumb({ alert, className, lead }: { alert: Alert; className?: string; lead?: boolean }) {
  const video = hasVideoThumb(alert);
  // On a phone the text goes under the thumbnail: a square one starts at the same edge, not centred in its column.
  return (
    <span aria-hidden className={cn("flex shrink-0 justify-center", "w-12 min-[22.5rem]:w-20 sm:w-22", !video && "max-sm:!w-auto", lead && video && "md:w-56", className)}>
      <span className={cn("block", video ? "w-full" : "w-12 sm:w-14")}>
        <AppImage {...imageInput(alert)} alt="" compact aspect={video ? "16 / 9" : "1 / 1"} className="rounded-lg" />
      </span>
    </span>
  );
}
