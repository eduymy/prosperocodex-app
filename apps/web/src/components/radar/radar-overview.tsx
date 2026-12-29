import Link from "next/link";
import { AnimatedNumber } from "@/components/motion/animated-number";
import { GrowBar } from "@/components/motion/draw-path";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/format";
import { firmwarePath } from "@/lib/radar";
import type { Overview } from "@/lib/radar-overview";

/**
 * SPEC013 / RF3 — How many verified tools cover each firmware version. The table is the content (it is what
 * a screen reader gets, with every number in text); the bar next to the count is decoration that grows
 * on entering the viewport.
 */
export function RadarOverview({ overview }: { overview: Overview }) {
  const { rows, maxVerified } = overview;
  return (
    <Table regionLabel="Herramientas verificadas por versión de firmware">
      <TableCaption className="sr-only">
        Para cada versión de firmware: cuántas herramientas de la matriz verificada la cubren (funcionan o
        funcionan en parte) y cuántas están parcheadas. {overview.total} herramientas en total.
      </TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead scope="col">Firmware</TableHead>
          <TableHead scope="col">Verificadas</TableHead>
          <TableHead scope="col" className="text-right">
            Funcionan
          </TableHead>
          <TableHead scope="col" className="text-right">
            Parciales
          </TableHead>
          <TableHead scope="col" className="text-right">
            Parcheadas
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r) => (
          <TableRow key={r.version}>
            <TableCell className="font-mono">
              <Link
                href={firmwarePath(r.version)}
                className="inline-block rounded-sm py-1 underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {r.version}
              </Link>
            </TableCell>
            <TableCell>
              <div className="flex min-w-32 items-center gap-2">
                <span aria-hidden className="block h-2 flex-1 overflow-hidden rounded-full bg-muted">
                  <GrowBar
                    className="block h-full rounded-full bg-success-foreground"
                    style={{ width: `${(r.verified / maxVerified) * 100}%` }}
                  />
                </span>
                <span className="w-6 text-right font-mono tabular-nums">
                  <AnimatedNumber value={r.verified} />
                </span>
              </div>
            </TableCell>
            <TableCell className="text-right font-mono tabular-nums">{r.works}</TableCell>
            <TableCell className="text-right font-mono tabular-nums">{r.partial}</TableCell>
            <TableCell className="text-right font-mono tabular-nums">{r.patched}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** Source line of the overview: the matrix is verified by hand, with a date. */
export function overviewNote(overview: Overview): string {
  return overview.lastVerifiedAt
    ? `${overview.total} herramientas en la matriz. Última verificación: ${formatDate(overview.lastVerifiedAt)}.`
    : "La matriz verificada está vacía por ahora.";
}
