import type { Metadata } from "next";
import { Suspense } from "react";
import { login } from "../actions/session";
import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SubmitButton } from "@/components/ui/submit-button";

export const metadata: Metadata = { title: "Acceso · Panel · Prospero Codex", robots: { index: false } };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

async function LoginForm({ searchParams }: Props) {
  const params = await searchParams;
  const next = typeof params.next === "string" ? params.next : "/admin";
  return (
    <form action={login} className="flex flex-col gap-4">
      {params.error && (
        <p id="login-error" role="alert" className="rounded-lg border border-destructive/50 bg-destructive/10 p-3 text-sm font-medium text-destructive">
          Error: email o contraseña incorrectos.
        </p>
      )}
      <input type="hidden" name="next" value={next} />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="email">Email</Label>
        <Input id="email" type="email" autoFocus={Boolean(params.error)} aria-invalid={params.error ? true : undefined} aria-describedby={params.error ? "login-error" : undefined} name="email" autoComplete="username" required />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="password">Contraseña</Label>
        <Input id="password" type="password" aria-invalid={params.error ? true : undefined} aria-describedby={params.error ? "login-error" : undefined} name="password" autoComplete="current-password" required minLength={12} />
      </div>
      <SubmitButton size="lg" pendingText="Entrando…">
        Entrar
      </SubmitButton>
    </form>
  );
}

/** SPEC006 / RF1 — Admin login (works without JS). There is no sign-up. */
export default function LoginPage({ searchParams }: PageProps<"/admin/login">) {
  return (
    <main id="contenido" tabIndex={-1} className="focus:outline-none mx-auto flex w-full max-w-sm flex-1 flex-col gap-6 px-4 py-16">
      <div className="flex items-center justify-between gap-3">
        {/* Under 375px the logo goes above the title, so the theme switch stays on the same row. */}
        <div className="flex items-center gap-2 max-[375px]:flex-col max-[375px]:items-start max-[375px]:gap-1">
          <Logo className="size-8" />
          <h1 className="text-2xl font-semibold">Panel de administración</h1>
        </div>
        <ThemeToggle />
      </div>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Cargando…</p>}>
        <LoginForm searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
