import type { ReactNode } from "react";
import { syne } from "@/components/brand/fonts";
import { MotionProvider } from "@/components/motion/motion-provider";

/**
 * Layout of the public pages (SPEC013 / T3). A route group: the URLs do not change. It carries the
 * Motion provider so `/admin` does not load it.
 */
export default function PublicLayout({ children }: { children: ReactNode }) {
  // `contents`: only exposes --font-syne; <body> keeps laying out the header and main directly.
  return (
    <div className={`${syne.variable} contents`}>
      <MotionProvider>{children}</MotionProvider>
    </div>
  );
}
