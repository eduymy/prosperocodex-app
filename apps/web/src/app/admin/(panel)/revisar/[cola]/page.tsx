import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AdminGate } from "@/components/admin/gate";
import { REVIEW_QUEUES } from "@/components/admin/review/registry";
import { ReviewScreen } from "@/components/admin/review/review-screen";
import { isQueueSlug } from "@/lib/admin/review";

// Same as /firmware/[version]: the heading reads `params` outside <Suspense> (only the URL, no I/O).
// The real 404 of an unknown queue comes from src/proxy.ts; notFound() covers client navigations.
export const instant = false;

export async function generateMetadata({ params }: PageProps<"/admin/revisar/[cola]">): Promise<Metadata> {
  const { cola } = await params;
  return { title: isQueueSlug(cola) ? `Revisar: ${REVIEW_QUEUES[cola].title} · Prospero Codex` : "Prospero Codex", robots: { index: false } };
}

/** SPEC020 / RF3 — Review of one queue, one item at a time. */
export default async function ReviewPage({ params, searchParams }: PageProps<"/admin/revisar/[cola]">) {
  const { cola } = await params;
  if (!isQueueSlug(cola)) notFound();
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm">
        <Link href="/admin" className="inline-flex min-h-6 items-center rounded-sm underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring">
          ← Inicio
        </Link>
      </p>
      <h1 className="text-2xl font-semibold">Revisar: {REVIEW_QUEUES[cola].title}</h1>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Cargando…</p>}>
        <AdminGate>{() => <ReviewScreen slug={cola} searchParams={searchParams} />}</AdminGate>
      </Suspense>
    </div>
  );
}
