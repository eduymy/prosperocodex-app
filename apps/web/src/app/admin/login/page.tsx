import type { Metadata } from "next";
import { Suspense } from "react";
import { login } from "../actions";
import { button, input, label } from "@/components/admin/ui";

export const metadata: Metadata = { title: "Acceso · Panel · Prospero Codex", robots: { index: false } };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

async function LoginForm({ searchParams }: Props) {
  const params = await searchParams;
  const next = typeof params.next === "string" ? params.next : "/admin";
  return (
    <form action={login} className="flex flex-col gap-4">
      {params.error && (
        <p role="alert" className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-200">
          Email o contraseña incorrectos.
        </p>
      )}
      <input type="hidden" name="next" value={next} />
      <label className={label}>
        Email
        <input className={input} type="email" name="email" autoComplete="username" required />
      </label>
      <label className={label}>
        Contraseña
        <input className={input} type="password" name="password" autoComplete="current-password" required minLength={12} />
      </label>
      <button className={button}>Entrar</button>
    </form>
  );
}

/** SPEC006 / RF1 — Admin login (works without JS). There is no sign-up. */
export default function LoginPage({ searchParams }: PageProps<"/admin/login">) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-6 px-4 py-16">
      <h1 className="text-2xl font-semibold">Panel de administración</h1>
      <Suspense fallback={<p className="text-sm text-neutral-500">Cargando…</p>}>
        <LoginForm searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
