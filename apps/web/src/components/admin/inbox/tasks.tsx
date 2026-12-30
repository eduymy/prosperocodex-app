import Link from "next/link";
import { candidateQueue } from "@/components/admin/review/queues/candidates";
import { countQueues } from "@/components/admin/review/registry";
import { Button } from "@/components/ui/button";
import { countUnsupported } from "@/lib/admin/firmware-review";
import { inboxTasks, unsupportedTask } from "@/lib/admin/inbox";
import { QUEUE_SLUGS } from "@/lib/admin/review";
import { getAdminSupabase } from "@/lib/admin/supabase";

/** SPEC020 / RF2 — Pending tasks, counted with the same loads as their review queues. */
export async function InboxTasks() {
  const supabase = await getAdminSupabase();
  // The candidates are loaded once, for both their number and the sensitive ones.
  const [candidates, counts, unsupported, info] = await Promise.all([
    candidateQueue.items(supabase).catch(() => null),
    countQueues(
      supabase,
      QUEUE_SLUGS.filter((slug) => slug !== "candidatos"),
    ),
    countUnsupported(supabase),
    supabase.from("firmware_info").select("latest_firmware").maybeSingle(),
  ]);
  const tasks = inboxTasks({ ...counts, candidatos: candidates?.length ?? null }, candidates?.filter((c) => c.sensitive).length);
  // SPEC029 / RF3: last, after the queues.
  const firmware = unsupportedTask(unsupported, (info.data as { latest_firmware: number } | null)?.latest_firmware ?? null);
  if (firmware) tasks.push(firmware);
  if (tasks.length === 0) return <p>No hay nada pendiente de revisar.</p>;

  return (
    <ul className="flex flex-col border-t">
      {tasks.map((task, i) => (
        <li key={task.slug} className="flex flex-wrap items-center justify-between gap-3 border-b py-4">
          <div className="flex min-w-0 flex-1 basis-64 flex-col gap-1">
            <h3 className="font-semibold">{task.heading}</h3>
            <p className="text-sm text-muted-foreground">{task.sentence}</p>
          </div>
          {/* The tasks come in priority order: only the first one is the main button. */}
          <Button asChild size="lg" variant={i === 0 ? "default" : "outline"}>
            <Link href={task.href}>
              Revisar<span className="sr-only">: {task.name}</span>
            </Link>
          </Button>
        </li>
      ))}
    </ul>
  );
}
