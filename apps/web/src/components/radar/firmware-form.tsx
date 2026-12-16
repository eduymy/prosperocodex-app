import Link from "next/link";

type Props = { value?: string; versions: string[]; error?: string | null };

/** Version selector: a plain GET form (`/?fw=13.60`, works without JS) plus quick chips. */
export function FirmwareForm({ value, versions, error }: Props) {
  return (
    <div className="flex flex-col gap-3">
      <form action="/" method="get" className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-sm">
          Firmware de tu consola
          <input
            name="fw"
            defaultValue={value}
            placeholder="13.60"
            inputMode="decimal"
            autoComplete="off"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "fw-error" : undefined}
            className="w-28 rounded border border-neutral-300 bg-transparent px-2 py-1 font-mono focus-visible:outline-2 focus-visible:outline-sky-600 dark:border-neutral-700"
          />
        </label>
        <button
          type="submit"
          className="rounded bg-sky-700 px-3 py-1.5 text-sm text-white hover:bg-sky-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 dark:bg-sky-400 dark:text-neutral-950"
        >
          Consultar
        </button>
      </form>
      {error && (
        <p id="fw-error" role="alert" className="text-sm text-rose-700 dark:text-rose-400">
          {error}
        </p>
      )}
      {versions.length > 0 && (
        <ul aria-label="Versiones habituales" className="flex flex-wrap gap-2">
          {versions.map((v) => (
            <li key={v}>
              <Link
                href={`/?fw=${v}`}
                aria-current={v === value ? "true" : undefined}
                className="inline-block rounded-full border border-neutral-300 px-2.5 py-0.5 font-mono text-xs hover:border-neutral-500 aria-[current]:border-sky-700 aria-[current]:bg-sky-700 aria-[current]:text-white dark:border-neutral-700"
              >
                {v}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
