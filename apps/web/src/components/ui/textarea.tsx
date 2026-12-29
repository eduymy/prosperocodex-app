import * as React from "react"
import { cn } from "@/lib/utils"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "flex min-h-16 w-full rounded-2xl border border-field-line bg-field px-4 py-2.5 text-base transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-field-focus focus-visible:ring-2 focus-visible:ring-field-focus disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-1 aria-invalid:ring-destructive aria-invalid:focus-visible:ring-2 aria-invalid:focus-visible:ring-field-focus md:text-sm",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
