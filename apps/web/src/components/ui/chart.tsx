"use client"

import * as React from "react"
import * as RechartsPrimitive from "recharts"
import { cn } from "@/lib/utils"

// Hand-copied from the shadcn/ui `chart` component (radix-nova), trimmed to what the project uses
// (container, config CSS variables and tooltip). Reviewed: no dependency beyond `recharts`.

export type ChartConfig = {
  [k in string]: {
    label?: React.ReactNode
    icon?: React.ComponentType
  } & ({ color?: string; theme?: never } | { color?: never; theme: Record<"light" | "dark", string> })
}

type ChartContextProps = { config: ChartConfig }

const ChartContext = React.createContext<ChartContextProps | null>(null)

function useChart() {
  const context = React.useContext(ChartContext)
  if (!context) throw new Error("useChart must be used within a <ChartContainer />")
  return context
}

function ChartContainer({
  id,
  className,
  children,
  config,
  ...props
}: React.ComponentProps<"div"> & {
  config: ChartConfig
  children: React.ComponentProps<typeof RechartsPrimitive.ResponsiveContainer>["children"]
}) {
  const uniqueId = React.useId()
  const chartId = `chart-${id ?? uniqueId.replace(/:/g, "")}`
  return (
    <ChartContext.Provider value={{ config }}>
      <div
        data-slot="chart"
        data-chart={chartId}
        className={cn(
          "flex aspect-video justify-center text-xs [&_.recharts-cartesian-axis-tick_text]:fill-muted-foreground [&_.recharts-cartesian-grid_line[stroke='#ccc']]:stroke-border/50 [&_.recharts-surface]:overflow-visible [&_.recharts-wrapper]:outline-none [&_.recharts-wrapper:focus-visible_.recharts-surface]:rounded-sm [&_.recharts-wrapper:focus-visible_.recharts-surface]:outline-2 [&_.recharts-wrapper:focus-visible_.recharts-surface]:outline-offset-4 [&_.recharts-wrapper:focus-visible_.recharts-surface]:outline-ring",
          className
        )}
        {...props}
      >
        <ChartStyle id={chartId} config={config} />
        <RechartsPrimitive.ResponsiveContainer>{children}</RechartsPrimitive.ResponsiveContainer>
      </div>
    </ChartContext.Provider>
  )
}

const THEMES = { light: "", dark: ".dark" } as const

function ChartStyle({ id, config }: { id: string; config: ChartConfig }) {
  const colorConfig = Object.entries(config).filter(([, c]) => c.theme ?? c.color)
  if (!colorConfig.length) return null
  return (
    <style
      dangerouslySetInnerHTML={{
        __html: Object.entries(THEMES)
          .map(
            ([theme, prefix]) => `
${prefix} [data-chart=${id}] {
${colorConfig
  .map(([key, c]) => {
    const color = c.theme?.[theme as keyof typeof c.theme] || c.color
    return color ? `  --color-${key}: ${color};` : null
  })
  .join("\n")}
}
`
          )
          .join("\n"),
      }}
    />
  )
}

const ChartTooltip = RechartsPrimitive.Tooltip

function ChartTooltipContent({
  active,
  payload,
  className,
  label,
  labelFormatter,
  formatter,
}: {
  active?: boolean
  payload?: ReadonlyArray<{ dataKey?: unknown; name?: unknown; value?: unknown; color?: string; payload?: unknown }>
  className?: string
  label?: React.ReactNode
  labelFormatter?: (label: React.ReactNode, payload: ReadonlyArray<unknown>) => React.ReactNode
  formatter?: (item: { dataKey?: unknown; name?: unknown; value?: unknown; payload?: unknown }) => React.ReactNode
}) {
  const { config } = useChart()
  if (!active || !payload?.length) return null
  return (
    <div
      className={cn(
        "grid min-w-32 items-start gap-1.5 rounded-lg border bg-background px-2.5 py-1.5 text-xs shadow-xl",
        className
      )}
    >
      <div className="font-medium">{labelFormatter ? labelFormatter(label, payload) : label}</div>
      <div className="grid gap-1">
        {payload.map((item, index) => {
          const key = String(item.name ?? item.dataKey ?? "value")
          return (
            <div key={index} className="flex items-center gap-2 text-muted-foreground">
              {formatter ? formatter(item) : (config[key]?.label ?? key)}
            </div>
          )
        })}
      </div>
    </div>
  )
}

export { ChartContainer, ChartStyle, ChartTooltip, ChartTooltipContent }
