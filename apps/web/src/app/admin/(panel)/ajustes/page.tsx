import Link from "next/link";
import { Suspense } from "react";
import { AdminGate } from "@/components/admin/gate";
import { Card, CardContent } from "@/components/ui/card";
import { SETTINGS_SECTIONS } from "@/lib/admin/nav";

/** SPEC020 / RF7 — Index of the settings. */
export default function SettingsPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold">Ajustes</h1>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Cargando…</p>}>
        <AdminGate>
          {() => (
            <ul className="grid gap-3 sm:grid-cols-2">
              {SETTINGS_SECTIONS.map(([slug, name, help]) => (
                <li key={slug}>
                  <Card className="relative h-full hover:bg-muted has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring">
                    <CardContent className="flex flex-col gap-1">
                      <h2 className="text-base font-semibold">
                        <Link href={`/admin/ajustes/${slug}`} className="underline underline-offset-4 outline-none after:absolute after:inset-0">
                          {name}
                        </Link>
                      </h2>
                      <p className="text-sm text-muted-foreground">{help}</p>
                    </CardContent>
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </AdminGate>
      </Suspense>
    </>
  );
}
