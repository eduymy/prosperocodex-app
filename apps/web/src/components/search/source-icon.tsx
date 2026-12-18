import { BookOpen, FileText, type LucideIcon } from "lucide-react";
import { sourceBrand } from "@/lib/search-groups";
import { cn } from "@/lib/utils";

/*
 * Brand marks: paths from Simple Icons (https://simpleicons.org, CC0 1.0 Universal, public domain),
 * "GitHub" and "YouTube", 24x24 viewBox. Inline so they need no dependency and no JS.
 */
const GITHUB_PATH =
  "M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12";
const YOUTUBE_PATH =
  "M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z";

const NEUTRAL: Record<string, LucideIcon> = { manual: FileText };

/** Decorative icon of a source (the visible kind label carries the meaning). Colour comes from the `src-*` tokens. */
export function SourceIcon({ kind, className }: { kind: string; className?: string }) {
  const brand = sourceBrand(kind);
  if (brand === "other") {
    const Icon = NEUTRAL[kind] ?? BookOpen;
    return <Icon aria-hidden className={cn("size-5 text-src-other", className)} />;
  }
  return (
    <svg
      aria-hidden
      focusable="false"
      viewBox="0 0 24 24"
      fill="currentColor"
      className={cn("size-5", brand === "github" ? "text-src-github" : "text-src-youtube", className)}
    >
      <path d={brand === "github" ? GITHUB_PATH : YOUTUBE_PATH} />
    </svg>
  );
}

/** Tailwind class of the card's side bar for a source kind (full class names so Tailwind sees them). */
export function sourceBarClass(kind: string): string {
  const brand = sourceBrand(kind);
  return brand === "github" ? "border-l-src-github" : brand === "youtube" ? "border-l-src-youtube" : "border-l-src-other";
}
