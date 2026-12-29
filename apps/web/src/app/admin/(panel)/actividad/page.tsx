import { cache, Suspense, type ReactNode } from "react";
import { AuditHistory } from "@/components/admin/activity/audit-history";
import { IngestionRuns } from "@/components/admin/activity/ingestion-runs";
import { SystemStatus } from "@/components/admin/activity/system-status";
import { TranscriptSummary } from "@/components/admin/activity/transcript-summary";
import { AdminGate } from "@/components/admin/gate";
import { SectionLink } from "@/components/admin/section-link";
import { getAdminAccess } from "@/lib/admin/auth";

const adminAccess = cache(getAdminAccess);

/** A block with its own loading state; nothing is queried for someone who is not an admin. */
function Block({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Cargando…</p>}>
      <AdminOnly>{children}</AdminOnly>
    </Suspense>
  );
}

async function AdminOnly({ children }: { children: ReactNode }) {
  return (await adminAccess()).status === "admin" ? children : null;
}

const INDEX = [
  ["estado", "Estado del sistema"],
  ["ingestas", "Últimas ingestas"],
  ["transcripciones", "Transcripciones"],
  ["historial", "Historial de cambios"],
] as const;

// The headings below are outside every Suspense, so the `#…` links always find them.
function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-3">
      <h2 id={id} className="scroll-mt-4 text-lg font-semibold">
        {title}
      </h2>
      <Block>{children}</Block>
    </section>
  );
}

/** SPEC020 / RF1 — What the system has been doing: status, ingestions, transcriptions and changes. */
export default function ActivityPage({ searchParams }: PageProps<"/admin/actividad">) {
  return (
    <>
      <h1 className="text-2xl font-semibold">Actividad</h1>
      {/* Says it once when the user is signed in but is not an admin. */}
      <Suspense fallback={null}>
        <AdminGate>{() => null}</AdminGate>
      </Suspense>
      <nav aria-label="En esta página">
        <ul className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
          {INDEX.map(([id, label]) => (
            <li key={id}>
              <SectionLink href={`#${id}`} className="rounded-sm underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
                {label}
              </SectionLink>
            </li>
          ))}
        </ul>
      </nav>
      {/* SystemStatus brings its own section and heading (`#estado`), also used by the panel home. */}
      <Block>
        <SystemStatus />
      </Block>
      <Section id={INDEX[1][0]} title={INDEX[1][1]}>
        <IngestionRuns />
      </Section>
      <Section id={INDEX[2][0]} title={INDEX[2][1]}>
        <TranscriptSummary />
      </Section>
      <Section id={INDEX[3][0]} title={INDEX[3][1]}>
        <AuditHistory searchParams={searchParams} />
      </Section>
    </>
  );
}
