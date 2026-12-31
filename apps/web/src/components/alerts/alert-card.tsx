import { AlertSummary, imageInput, StretchedTitle, TodayMark, UnitBadges, When } from "@/components/alerts/alert-parts";
import { OlderVersions } from "@/components/alerts/older-versions";
import { AppImage } from "@/components/app-image";
import { HoverLift } from "@/components/motion/hover-lift";
import { StaggerItem } from "@/components/motion/reveal";
import type { CardUnit } from "@/lib/alerts-groups";
import type { CardSpan } from "@/lib/alerts-layout";
import { unitSummary } from "@/lib/alerts-summary";
import { resolveAppImage, type AppImageInfo } from "@/lib/app-image";
import { cn } from "@/lib/utils";

const ALT: Record<AppImageInfo["kind"], (title: string) => string> = {
  video: (t) => `Miniatura del vídeo: ${t}`,
  icon: (t) => `Icono de la app de la alerta: ${t}`,
  social: (t) => `Imagen social del repositorio de la alerta: ${t}`,
  generated: (t) => `Portada de la alerta: ${t}`,
};

/**
 * Featured card (SPEC026 / D2). On a phone the large ones keep the image on top and the small ones put it
 * beside the text; from `sm` every image is on top.
 */
export function AlertCard({ unit, now, span, priority }: { unit: CardUnit; now: Date; span: CardSpan; priority: boolean }) {
  const [alert] = unit.items;
  const big = span === 6;
  const kind = resolveAppImage(imageInput(alert)).kind;
  const today = unit.todayCount > 0;
  const risk = unit.kind === "releases" ? unit.riskCount > 0 : alert.type === "warning";
  // On a phone a small card has no room for a GitHub social card: it shows the owner avatar instead.
  const avatarOnPhone = !big && kind === "social";
  return (
    <StaggerItem as="li" className={cn("flex min-w-0 sm:col-span-6", big ? "min-[56.25rem]:col-span-6" : "min-[56.25rem]:col-span-4")}>
      <HoverLift className="flex w-full rounded-3xl">
        <div
          className={cn(
            "@container flex w-full min-w-0 flex-col overflow-hidden rounded-3xl bg-card text-card-foreground",
            // The risk border wins over today's, which also has its mark in text.
            risk ? "ring-2 ring-destructive/60" : today ? "ring-2 ring-brand-accent" : "ring-1 ring-foreground/10 hover:ring-field-line",
            // The focus ring of the title goes around the card: over the image it could not be seen.
            "has-[p>a:focus-visible]:ring-3 has-[p>a:focus-visible]:ring-ring",
          )}
        >
          {/* A small card on a phone: image beside badges and title, and the rest below at full width. */}
          <div className={cn("relative flex flex-1 rounded-3xl", big ? "flex-col" : "flex-row flex-wrap content-start sm:flex-col sm:flex-nowrap")}>
            <div
              className={cn(
                !big && "shrink-0 self-start pt-3 pl-3 max-sm:@max-[16rem]:hidden sm:w-auto sm:self-auto sm:p-0",
                // An avatar is as wide as itself, so that it lines up with the text under it.
                !big && (avatarOnPhone ? "max-sm:w-auto" : "max-sm:w-24 max-sm:min-[22.5rem]:w-32"),
              )}
            >
              {avatarOnPhone && (
                <span className="block w-20 sm:hidden">
                  <AppImage {...imageInput(alert)} alt={ALT[kind](alert.title)} aspect="1 / 1" compact sizes="480px" className="rounded-xl" />
                </span>
              )}
              <span className={cn("block", avatarOnPhone && "max-sm:hidden")}>
                <AppImage
                  {...imageInput(alert)}
                  alt={ALT[kind](alert.title)}
                  aspect="16 / 9"
                  priority={priority}
                  sizes={big ? "(min-width: 640px) 50vw, 100vw" : "(min-width: 900px) 33vw, (min-width: 640px) 50vw, 128px"}
                  className={cn(!big && "rounded-lg sm:rounded-none", kind === "social" && "bg-white dark:brightness-90 [&_img]:object-contain")}
                />
              </span>
            </div>
            <div className={cn("flex min-w-0 flex-col items-start gap-2 px-3 pt-3 sm:px-4", !big && "flex-1 sm:flex-none")}>
              <div className="flex flex-wrap items-center gap-1.5">
                {today && <TodayMark />}
                <UnitBadges unit={unit} />
              </div>
              <StretchedTitle alert={alert} className={cn("wrap-anywhere [&_a]:after:rounded-3xl [&_a]:focus-visible:after:outline-0", big ? "text-[1.0625rem] sm:text-lg" : "text-[0.9375rem]")} />
            </div>
            <div className={cn("flex w-full min-w-0 flex-col items-start gap-2 px-3 pt-2 pb-3 sm:px-4", big ? "flex-1" : "sm:flex-1")}>
              <AlertSummary text={unitSummary(unit)} />
              <p className="mt-auto flex flex-col text-xs text-muted-foreground">
                <span className="wrap-anywhere">{alert.source}</span>
                <When alert={alert} now={now} />
              </p>
            </div>
          </div>
          {unit.kind === "releases" && <OlderVersions unit={unit} now={now} className="px-3 pb-3 sm:px-4" />}
        </div>
      </HoverLift>
    </StaggerItem>
  );
}
