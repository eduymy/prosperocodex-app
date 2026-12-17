type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Result of the last action (`?ok=` / `?error=`), announced to screen readers. */
export async function Flash({ searchParams }: Props) {
  const params = await searchParams;
  const ok = first(params.ok);
  const error = first(params.error);
  if (!ok && !error) return null;
  return error ? (
    <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-foreground">
      ✗ {error}
    </p>
  ) : (
    <p role="status" className="rounded-lg border bg-muted p-3 text-sm text-foreground">
      ✓ {ok}
    </p>
  );
}
