import Link from "next/link";
import { AppImage } from "@/components/app-image";
import { HoverLift } from "@/components/motion/hover-lift";
import { StaggerItem } from "@/components/motion/reveal";
import { Card, CardContent } from "@/components/ui/card";
import { AlertTypeBadge } from "@/components/alerts/alert-type-badge";
import { alertFirmware, formatAge, type Alert } from "@/lib/alerts";
import { cardImageLayout, type BentoItem, type CardImageKind } from "@/lib/alerts-layout";
import { resolveAppImage } from "@/lib/app-image";
import { cn } from "@/lib/utils";

const SPAN_MD: Record<number, string> = { 1: "md:col-span-1", 2: "md:col-span-2" };
const SPAN_LG: Record<number, string> = {
  1: "lg:col-span-1",
  2: "lg:col-span-2",
  3: "lg:col-span-3",
  4: "lg:col-span-4",
};

type Props = { alert: Alert; now: Date; layout: BentoItem; compact?: boolean; priority?: boolean };

const ALT: Record<CardImageKind, (title: string) => string> = {
  video: (t) => `Miniatura del vídeo: ${t}`,
  icon: (t) => `Icono de la app de la alerta: ${t}`,
  social: (t) => `Imagen social del repositorio de la alerta: ${t}`,
  generated: (t) => `Portada de la alerta: ${t}`,
};

/** Classes per layout mode. Row mode is chosen with container queries on the card itself (full strings: Tailwind scans them). */
const MODE = {
  always: {
    card: "flex-row",
    media: "w-24 grow-0 self-stretch min-h-24 aspect-auto sm:w-28",
    body: "flex-1 justify-center",
    source: "mt-0",
  },
  wide: {
    card: "@min-[40rem]:flex-row",
    media: "@min-[40rem]:w-64 @min-[40rem]:grow-0 @min-[40rem]:self-stretch @min-[40rem]:min-h-28 @min-[40rem]:aspect-auto",
    body: "flex-none @min-[40rem]:flex-1 @min-[40rem]:justify-center",
    source: "mt-auto @min-[40rem]:mt-0",
  },
} as const;

/**
 * One Bento card (SPEC013 / RF5): every card has an image or a generated cover (cascade of `AppImage`:
 * video thumbnail → catalog icon → GitHub social image → cover). Where it goes depends on the width of the
 * card itself (`cardImageLayout` + container queries): on top with the ratio of its image, which absorbs the
 * extra height of the row, or in a side column when there is room. So no box is left empty and the badge
 * (icon + text) is never squeezed into a narrow column. Then title, source and age, and the firmware range.
 * The title is the only link to the source and stretches over the whole card (`after:inset-0`); the firmware
 * link sits above it. Alerts have no category: the alert type themes the cover.
 */
export function AlertItem({ alert, now, layout, compact = false, priority = false }: Props) {
  const fw = alertFirmware(alert);
  const input = { name: alert.source, category: alert.type, alert: true, url: alert.url, imageUrl: alert.imageUrl } as const;
  const kind = resolveAppImage(input).kind;
  const shape = cardImageLayout(kind, compact);
  const mode = MODE[shape.rowFrom];
  return (
    <StaggerItem as="li" className={cn("flex", SPAN_MD[layout.md], SPAN_LG[layout.lg])}>
      <HoverLift className="@container flex w-full rounded-xl">
        <Card
          size="sm"
          className={cn(
            "relative w-full gap-0 py-0 transition-colors hover:bg-muted/30 has-[[data-stretched]:focus-visible]:ring-2 has-[[data-stretched]:focus-visible]:ring-ring",
            mode.card,
          )}
        >
          <div
            className={cn("relative aspect-(--ar) shrink-0 grow overflow-hidden bg-muted @min-[28rem]:aspect-(--ar-w)", mode.media)}
            style={{ "--ar": shape.aspect, "--ar-w": shape.aspectWide ?? shape.aspect } as React.CSSProperties}
          >
            <AppImage
              {...input}
              alt={ALT[kind](alert.title)}
              aspect="auto"
              priority={priority}
              className="absolute inset-0 h-full"
            />
          </div>
          <CardContent className={cn("flex min-w-0 flex-col gap-2 py-3", mode.body)}>
            <div>
              <AlertTypeBadge type={alert.type} label={alert.label} className="h-auto min-h-5 max-w-full whitespace-normal py-0.5" />
            </div>
            <p className={cn("font-medium leading-snug", layout.featured && "lg:text-lg")}>
              <a
                href={alert.url}
                rel="noopener noreferrer"
                data-stretched
                className="outline-none after:absolute after:inset-0 after:content-[''] hover:underline hover:underline-offset-4"
              >
                {alert.title}
              </a>
            </p>
            <p className={cn("text-xs text-muted-foreground", mode.source)}>
              {alert.source} · <time dateTime={alert.publishedAt}>{formatAge(alert.publishedAt, now)}</time>
              {fw && (
                <>
                  {" "}
                  · Firmware{" "}
                  <Link
                    href={fw.href}
                    className="relative z-10 rounded-sm font-mono underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {fw.text}
                  </Link>
                </>
              )}
            </p>
          </CardContent>
        </Card>
      </HoverLift>
    </StaggerItem>
  );
}
