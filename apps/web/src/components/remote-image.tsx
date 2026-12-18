"use client";

import Image from "next/image";
import { useState, type ReactNode } from "react";

type Props = {
  src: string;
  alt: string;
  width: number;
  height: number;
  /** Rendered instead of the image when it fails to load (the server-rendered generated cover). */
  fallback: ReactNode;
  className?: string;
  unoptimized?: boolean;
  priority?: boolean;
  /** `sizes` of the image. Default: a card of a grid. Pass the real box for thumbnails. */
  sizes?: string;
  /** `avatar`: show only the owner avatar of a GitHub social card (1200x600; the avatar is the 200x200 square at x=920, y=80). */
  crop?: "avatar";
};

// Position of the avatar in a GitHub social card, as fractions of the box (checked 18-12-2026 on real repos).
const AVATAR_STYLE = { width: "600%", left: "-460%", top: "-40%" } as const;

/** The only client part of `AppImage`: `next/image` plus the swap to the cover on a load error. */
export function RemoteImage({ src, alt, width, height, fallback, className, unoptimized, priority, sizes, crop }: Props) {
  const [failed, setFailed] = useState(false);
  if (failed) return <>{fallback}</>;
  return (
    <Image
      src={src}
      alt={alt}
      width={width}
      height={height}
      sizes={sizes ?? "(min-width: 1024px) 25vw, (min-width: 768px) 50vw, 100vw"}
      className={crop === "avatar" ? "absolute h-auto max-w-none" : className}
      style={crop === "avatar" ? AVATAR_STYLE : undefined}
      unoptimized={unoptimized}
      priority={priority}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}
