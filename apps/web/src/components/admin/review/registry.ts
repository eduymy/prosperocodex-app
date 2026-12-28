import type { SupabaseClient } from "@supabase/supabase-js";
import type { ReviewQueue } from "@/components/admin/review/queue";
import { candidateQueue } from "@/components/admin/review/queues/candidates";
import { detectedQueue } from "@/components/admin/review/queues/detected";
import { signalQueue } from "@/components/admin/review/queues/signals";
import { staleQueue } from "@/components/admin/review/queues/stale";
import { unrangedQueue } from "@/components/admin/review/queues/unranged";
import { QUEUE_SLUGS, type QueueSlug } from "@/lib/admin/review";

export const REVIEW_QUEUES: Record<QueueSlug, ReviewQueue> = {
  candidatos: candidateQueue,
  detectado: detectedQueue,
  senales: signalQueue,
  "sin-rango": unrangedQueue,
  desfasadas: staleQueue,
};

/** Pending items of each queue, from the same loads the queues use; `null` when one cannot be read. */
export async function countQueues(supabase: SupabaseClient, slugs: readonly QueueSlug[] = QUEUE_SLUGS) {
  const counts = await Promise.all(
    slugs.map((slug) =>
      REVIEW_QUEUES[slug].load(supabase).then(
        (entries) => entries.length,
        () => null,
      ),
    ),
  );
  return Object.fromEntries(slugs.map((slug, i) => [slug, counts[i]])) as Record<QueueSlug, number | null>;
}
