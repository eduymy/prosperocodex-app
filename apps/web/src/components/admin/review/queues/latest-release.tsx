import { releaseHref, type Detected } from "@/lib/admin/firmware";
import { formatDate } from "@/lib/admin/format";

/** SPEC023 / D4 — Latest release of the repo, whether or not it declares a firmware range. */
export function LatestRelease({ d }: { d: Detected }) {
  if (!d.latest_release_tag) return <p className="leading-6">Última release: sin releases</p>;
  return (
    <p className="leading-6">
      Última release:{" "}
      <a href={releaseHref(d.repo_full_name, d.latest_release_tag)} rel="noopener noreferrer" className="rounded-sm py-1.5 font-mono underline underline-offset-4 wrap-anywhere">
        {d.latest_release_tag}
        <span className="sr-only"> de {d.repo_full_name}</span>
      </a>
      {d.latest_release_at && ` · publicada ${formatDate(d.latest_release_at)}`}
    </p>
  );
}
