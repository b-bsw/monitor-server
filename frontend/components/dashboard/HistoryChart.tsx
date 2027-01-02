"use client";

import { useState } from "react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  XAxis,
  YAxis,
} from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { Button } from "@/components/ui/button";
import { chartColors } from "@/lib/chartColors";
import { breakGaps, formatMetric } from "@/lib/chartData";

type Bucket = { x: number; Avg: number; Min: number; Max: number };

const clock = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
});
const calendar = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
});

export function shortDate(seconds: number) {
  return calendar.format(seconds * 1000) + " " + clock.format(seconds * 1000);
}

export function HistoryChart({
  points,
  metric,
}: {
  points: Bucket[];
  metric: string;
}) {
  const [band, setBand] = useState(true);
  if (!points.length) return null;
  const color =
    metric.startsWith("RAM") || metric === "TX B/s"
      ? chartColors.green
      : metric.endsWith(" °C")
        ? chartColors.yellow
        : chartColors.lightBlue;
  const display = (n: number) => formatMetric(metric, n);
  const days = points[points.length - 1].x - points[0].x > 86400;
  const rows = breakGaps(points, 90).map((p) => ({
    ...p,
    range: p.Min == null ? null : [p.Min, p.Max],
  }));
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-4 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-2">
          <span className="w-4 border-t-2" style={{ borderColor: color }} />
          Average
        </span>
        <Button
          variant="ghost"
          size="sm"
          aria-pressed={band}
          className="text-xs aria-pressed:bg-secondary pointer-coarse:min-h-11"
          onClick={() => setBand(!band)}
        >
          <span
            className="h-2.5 w-4 rounded-xs border"
            style={{
              backgroundColor: band ? color + "55" : "transparent",
              borderColor: color,
            }}
          />
          Min – Max
        </Button>
      </div>
      <ChartContainer
        className="h-60 sm:h-80"
        config={{
          Avg: { label: "Avg", color },
          range: { label: "Min – Max", color: color + "80" },
        }}
      >
        <ComposedChart
          data={rows}
          margin={{ top: 8, left: 4, right: 10, bottom: 0 }}
          aria-label={metric + " trend"}
          accessibilityLayer
        >
          <CartesianGrid
            vertical={false}
            strokeDasharray="3 4"
            stroke={chartColors.grid}
          />
          <XAxis
            dataKey="x"
            type="number"
            domain={["dataMin", "dataMax"]}
            axisLine={false}
            tickLine={false}
            tick={{ fill: "var(--muted-foreground)" }}
            minTickGap={28}
            tickMargin={9}
            tickFormatter={(s) => (days ? calendar : clock).format(s * 1000)}
          />
          <YAxis
            tick={{ fill: "var(--muted-foreground)" }}
            tickFormatter={display}
            width="auto"
            axisLine={false}
            tickMargin={8}
            tickLine={false}
            domain={[(min: number) => Math.min(0, min), "auto"]}
          />
          <ChartTooltip
            isAnimationActive={false}
            cursor={{ stroke: "#71717a", strokeDasharray: "3 3" }}
            content={({ active, payload }) => (
              <ChartTooltipContent
                active={active}
                payload={payload}
                format={display}
                title={
                  payload[0]?.payload?.x != null
                    ? shortDate(payload[0].payload.x)
                    : undefined
                }
              />
            )}
          />
          {band && (
            <Area
              type="linear"
              dataKey="range"
              stroke="none"
              fill={color}
              fillOpacity={0.19}
              isAnimationActive={false}
              activeDot={false}
            />
          )}
          <Line
            type="linear"
            dataKey="Avg"
            stroke="var(--color-Avg)"
            strokeWidth={2}
            dot={points.length === 1 ? { r: 3 } : false}
            activeDot={{ r: 4, strokeWidth: 1 }}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ChartContainer>
    </div>
  );
}
