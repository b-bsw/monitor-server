"use client";

// Adapted from shadcn/ui's New York Chart. The dashboard has one dark palette.
import * as React from "react";
import {
  ResponsiveContainer,
  Tooltip,
  type TooltipContentProps,
} from "recharts";
import { cn } from "@/lib/utils";

export type ChartConfig = Record<string, { label: string; color: string }>;
const ChartContext = React.createContext<ChartConfig>({});

export function ChartContainer({
  config,
  children,
  className,
  style,
  ...props
}: React.ComponentProps<"div"> & {
  config: ChartConfig;
  children: React.ComponentProps<typeof ResponsiveContainer>["children"];
}) {
  const colors = Object.fromEntries(
    Object.entries(config).map(([key, entry]) => [
      "--color-" + key,
      entry.color,
    ]),
  );
  return (
    <ChartContext.Provider value={config}>
      <div
        data-slot="chart"
        className={cn(
          "relative w-full min-w-0 text-xs tabular-nums [&_.recharts-cartesian-axis-tick_text]:fill-muted-foreground [&_.recharts-layer]:outline-hidden [&_.recharts-surface:focus-visible]:outline-ring",
          className,
        )}
        style={{ ...colors, ...style }}
        {...props}
      >
        <ResponsiveContainer initialDimension={{ width: 320, height: 160 }}>
          {children}
        </ResponsiveContainer>
      </div>
    </ChartContext.Provider>
  );
}

export const ChartTooltip = Tooltip;

export function ChartTooltipContent({
  active,
  payload,
  format,
  title,
}: Pick<TooltipContentProps<number, string>, "active" | "payload"> & {
  format: (value: number) => string;
  title?: string;
}) {
  const config = React.useContext(ChartContext);
  if (!active || !payload.length) return null;
  return (
    <div className="grid min-w-32 gap-1.5 rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
      {title && <div className="text-muted-foreground">{title}</div>}
      {payload.map(({ dataKey, value }) => {
        const key = String(dataKey);
        const item = config[key];
        if (!item || value == null) return null;
        return (
          <div key={key} className="flex items-center gap-2">
            <span
              className="size-2 shrink-0 rounded-xs"
              style={{ background: item.color }}
            />
            <span className="mr-auto text-muted-foreground">{item.label}</span>
            <strong className="font-medium text-foreground">
              {Array.isArray(value)
                ? value.map(Number).map(format).join(" – ")
                : format(Number(value))}
            </strong>
          </div>
        );
      })}
    </div>
  );
}
