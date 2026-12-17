import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { AlertTypeBadge } from "@/components/alerts/alert-type-badge";
import { alertFirmware, formatAge, type Alert } from "@/lib/alerts";
import { youtubeThumbnail, youtubeVideoId, type BentoItem } from "@/lib/alerts-layout";
import { cn } from "@/lib/utils";

const SPAN_MD: Record<number, string> = { 1: "md:col-span-1", 2: "md:col-span-2" };
const SPAN_LG: Record<number, string> = {
  1: "lg:col-span-1",
  2: "lg:col-span-2",
  3: "lg:col-span-3",
  4: "lg:col-span-4",
};

type Props = { alert: Alert; now: Date; layout: BentoItem; compact?: boolean };

/**
 * One Bento card: type badge (icon + text), title, source and age, firmware range. YouTube alerts get a
 * fixed 16:9 thumbnail. The title is the only link to the source and stretches over the whole card
 * (`after:inset-0`); the firmware link sits above it. A plain `<img>`: the thumbnail is already 320x180,
 * so `next/image` would only add an optimizer round trip and a `remotePatterns` entry.
 * `compact` (the home page) keeps the thumbnail only on the featured cards, so the radar stays within reach.
 */
export function AlertItem({ alert, now, layout, compact = false }: Props) {
  const fw = alertFirmware(alert);
  const videoId = alert.origin === "youtube" && (!compact || layout.featured) ? youtubeVideoId(alert.url) : null;
  return (
    <li className={cn("flex", SPAN_MD[layout.md], SPAN_LG[layout.lg])}>
      <Card
        size="sm"
        className="relative w-full transition-colors hover:bg-muted/30 has-[[data-stretched]:focus-visible]:ring-2 has-[[data-stretched]:focus-visible]:ring-ring"
      >
        {videoId && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={youtubeThumbnail(videoId)}
            alt={`Miniatura del vídeo: ${alert.title}`}
            width={320}
            height={180}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className="aspect-video w-full bg-muted object-cover max-h-44"
          />
        )}
        <CardContent className="flex flex-1 flex-col gap-2">
          <div>
            <AlertTypeBadge type={alert.type} label={alert.label} />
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
          <p className="mt-auto text-xs text-muted-foreground">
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
    </li>
  );
}
