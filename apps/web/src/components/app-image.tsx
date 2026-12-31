import { AppCover } from "@/components/app-cover";
import { RemoteImage } from "@/components/remote-image";
import { aspectOf, resolveAppImage, type AppImageInput } from "@/lib/app-image";
import { cn } from "@/lib/utils";

type Props = AppImageInput & {
  /** Descriptive alt of the image. Default: "Imagen de <name>". The cover has no alt (the name is text). */
  alt?: string;
  /** CSS `aspect-ratio` of the box, e.g. `"16 / 9"`. Default: the natural ratio of the resolved level. */
  aspect?: string;
  priority?: boolean;
  /** Small fixed thumbnail (ranking rows): tight icon padding and a `sizes` hint for the box. With `aspect="1 / 1"`,
   *  a GitHub social card is cropped to the owner avatar and a cover shows only its icon. */
  compact?: boolean;
  /** `sizes` of the image, when the default of a grid card does not fit. */
  sizes?: string;
  className?: string;
};

/**
 * Image of an app, video or result (SPEC013 / D3, RF7): video thumbnail → catalog icon → GitHub social
 * image → generated cover. A fixed-ratio box (no layout shift); if the remote image fails, the client island
 * swaps in the cover. Server component: only `RemoteImage` ships JS. Icons are shown `contain`, centred
 * on a muted background, because they are square and often transparent.
 */
export function AppImage({ alt, aspect, priority, compact, sizes, className, ...input }: Props) {
  const info = resolveAppImage(input);
  const cover = <AppCover category={input.category} alert={input.alert} icon={input.icon} name={input.name} iconOnly={compact && aspect === "1 / 1"} />;
  const box = cn("relative block w-full overflow-hidden bg-muted", className);
  if (info.kind === "generated") {
    return (
      <div className={box} style={{ aspectRatio: aspect ?? "16 / 9" }}>
        {cover}
      </div>
    );
  }
  const isIcon = info.kind === "icon";
  // A 40 px square thumbnail of a GitHub social card is unreadable: show the owner avatar (see `RemoteImage`).
  const avatar = info.kind === "social" && compact && aspect === "1 / 1";
  return (
    <div className={box} style={{ aspectRatio: aspect ?? aspectOf(info) }}>
      <RemoteImage
        src={info.src}
        alt={alt ?? `Imagen de ${input.name}`}
        width={info.width}
        height={info.height}
        fallback={cover}
        className={avatar ? "" : isIcon ? (compact ? "size-full object-contain p-1" : "size-full object-contain p-4") : "size-full object-cover"}
        sizes={avatar ? (sizes ?? "240px") : compact ? "80px" : sizes}
        crop={avatar ? "avatar" : undefined}
        unoptimized={info.kind === "video" || info.src.endsWith(".svg")}
        priority={priority}
      />
    </div>
  );
}
