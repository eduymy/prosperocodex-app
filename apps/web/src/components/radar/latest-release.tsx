import { formatDate } from "@/lib/format";
import { releaseUrl } from "@/lib/radar";
import { cn } from "@/lib/utils";
import { textLinkClass } from "./radar-row";

type Props = {
  /** `owner/repo`; without one there is nothing to show. */
  repo: string | null;
  name: string;
  tag: string | null;
  at: string | null;
  className?: string;
  /** `inherit` keeps the colour of a coloured box. */
  tone?: "default" | "inherit";
};

/** SPEC023 / D4 — Latest stable release of a project (version, date and link), apart from its firmware. */
export function LatestRelease({ repo, name, tag, at, className, tone = "default" }: Props) {
  if (!repo) return null;
  const classes = cn("text-sm leading-6 wrap-anywhere", tone === "default" && !tag && "text-muted-foreground", className);
  if (!tag) return <p className={classes}>Sin releases</p>;
  return (
    <p className={classes}>
      Última release:{" "}
      <a
        href={releaseUrl(repo, tag)}
        rel="noreferrer"
        className={cn(textLinkClass, "font-mono")}
      >
        {tag}
        <span className="sr-only"> de {name}</span>
      </a>
      {at && (
        <>
          {" "}
          · publicada el <time dateTime={at}>{formatDate(at)}</time>
        </>
      )}
    </p>
  );
}
