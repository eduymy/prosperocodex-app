import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { inboxWarnings } from "@/lib/admin/inbox";
import { getAdminSupabase } from "@/lib/admin/supabase";

const read = ({ count, error }: { count: number | null; error: unknown }) => (error ? null : count);

/** SPEC020 / RF2 — Errors of repos, channels and catalogs; nothing is drawn without them. */
export async function InboxWarnings() {
  const supabase = await getAdminSupabase();
  const head = { count: "exact", head: true } as const;
  const [repos, channels, requests, catalogs] = await Promise.all([
    supabase.from("github_repos").select("id", head).eq("tracked", true).not("sync_error", "is", null),
    supabase.from("youtube_channels").select("channel_id", head).not("last_error", "is", null),
    supabase.from("youtube_channel_requests").select("handle", head).not("last_error", "is", null),
    supabase.from("catalog_sources").select("id", head).not("last_error", "is", null),
  ]);
  const warnings = inboxWarnings({ repos: read(repos), channels: read(channels), requests: read(requests), catalogs: read(catalogs) });
  if (warnings.length === 0) return null;

  return (
    <section aria-labelledby="avisos" className="flex flex-col gap-3">
      <h2 id="avisos" className="text-lg font-semibold">
        Avisos
      </h2>
      <ul className="flex flex-col gap-2">
        {warnings.map((w) => (
          <li key={w.key} className="flex items-start gap-2 text-sm">
            <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-warning-foreground" />
            <p>
              {w.text}{" "}
              <Link href={w.href} className="rounded-sm underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {w.link}
                <span className="sr-only">: {w.about}</span>
              </Link>
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
