type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Result of the last action (`?ok=` / `?error=`), announced to screen readers. */
export async function Flash({ searchParams }: Props) {
  const params = await searchParams;
  const ok = first(params.ok);
  const error = first(params.error);
  if (!ok && !error) return null;
  return error ? (
    <p role="alert" className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-200">
      ✗ {error}
    </p>
  ) : (
    <p role="status" className="rounded border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
      ✓ {ok}
    </p>
  );
}
