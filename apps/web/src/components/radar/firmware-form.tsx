import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

type Props = {
  value?: string;
  versions: string[];
  error?: string | null;
  /** Page the form submits to (`?fw=13.60`). Defaults to the home page. */
  action?: string;
  /** Link of each quick chip. Defaults to `${action}?fw=<version>`. */
  chipHref?: (version: string) => string;
};

/** Version selector: a plain GET form (`/?fw=13.60`, works without JS) plus quick chips. */
export function FirmwareForm({ value, versions, error, action = "/", chipHref }: Props) {
  const hrefFor = chipHref ?? ((v: string) => `${action}?fw=${v}`);
  return (
    <div className="flex flex-col gap-3">
      <form action={action} method="get" className="flex flex-wrap items-end gap-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="fw">Firmware de tu consola</Label>
          <Input
            id="fw"
            name="fw"
            defaultValue={value}
            placeholder="13.60"
            inputMode="decimal"
            autoComplete="off"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "fw-error" : undefined}
            className="w-28 font-mono"
          />
        </div>
        <Button type="submit">Consultar</Button>
      </form>
      {error && (
        <p id="fw-error" role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {versions.length > 0 && (
        <ul aria-label="Versiones habituales" className="flex flex-wrap gap-2">
          {versions.map((v) => (
            <li key={v}>
              <Link
                href={hrefFor(v)}
                aria-current={v === value ? "true" : undefined}
                className={cn(
                  buttonVariants({ variant: "outline", size: "xs" }),
                  "rounded-full font-mono aria-[current]:border-primary aria-[current]:bg-primary aria-[current]:text-primary-foreground dark:aria-[current]:border-primary dark:aria-[current]:bg-primary"
                )}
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
