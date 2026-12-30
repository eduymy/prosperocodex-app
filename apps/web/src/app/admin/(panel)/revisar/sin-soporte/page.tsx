import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AdminGate } from "@/components/admin/gate";
import { UnsupportedList } from "@/components/admin/review/unsupported-list";

export const metadata: Metadata = { title: "Revisar: No llegan al último firmware · Prospero Codex", robots: { index: false } };

/** SPEC029 / RF1, RF2 — What to review when a firmware comes out. */
export default function UnsupportedPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm">
        <Link href="/admin" className="inline-flex min-h-6 items-center rounded-sm underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring">
          ← Inicio
        </Link>
      </p>
      {/* The heading, with the version, is part of what loads: it needs the database. */}
      <Suspense fallback={<p className="text-sm text-muted-foreground">Cargando…</p>}>
        <AdminGate>{() => <UnsupportedList searchParams={searchParams} />}</AdminGate>
      </Suspense>
    </div>
  );
}
