"use client";

import { useId } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceDot,
  XAxis,
  YAxis,
} from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import type { Reading } from "@/lib/chartData";
import { chartColors } from "@/lib/chartColors";
import { formatBps } from "@/lib/format";

const trafficConfig = {
  tx: { label: "Upload", color: chartColors.green },
  rx: { label: "Download", color: chartColors.lightBlue },
};

type Props = {
  data: Reading[];
  config: ChartConfig;
  label: string;
  format: (n: number) => string;
  timeLabel?: (x: number) => string;
  domain?: [number, number];
  ceiling?: number;
  className: string;
  axes?: boolean;
};

export function TrendChart({
  data,
  config,
  label,
  format,
  timeLabel,
  domain,
  ceiling,
  className,
  axes = false,
}: Props) {
  const id = useId().replace(/:/g, "");
  const keys = Object.keys(config);
  const last = data.at(-1);
  if (!last) return <div aria-hidden className={className} />;
  return (
    <ChartContainer config={config} className={className}>
      <AreaChart
        data={data}
        aria-label={label}
        accessibilityLayer={axes}
        margin={{ left: 4, right: 4, top: 6, bottom: 5 }}
      >
        <defs>
          {keys.map((k) => (
            <linearGradient key={k} id={id + k} x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="0%"
                stopColor={config[k].color}
                stopOpacity={0.28}
              />
              <stop
                offset="100%"
                stopColor={config[k].color}
                stopOpacity={0.015}
              />
            </linearGradient>
          ))}
        </defs>
        <CartesianGrid
          vertical={false}
          stroke={chartColors.grid}
          strokeDasharray="3 4"
        />
        <XAxis
          dataKey="x"
          type="number"
          domain={domain ?? ["dataMin", "dataMax"]}
          hide
        />
        <YAxis
          tick={{ fill: "var(--muted-foreground)" }}
          hide={!axes}
          orientation="right"
          width={axes ? 80 : 0}
          tickCount={axes ? 4 : 3}
          tickFormatter={format}
          axisLine={false}
          tickLine={false}
          domain={[0, ceiling ?? "auto"]}
        />
        <ChartTooltip
          isAnimationActive={false}
          cursor={{ stroke: "#71717a", strokeDasharray: "3 3" }}
          content={({ active, payload }) => (
            <ChartTooltipContent
              active={active}
              payload={payload}
              format={format}
              title={timeLabel?.(payload[0]?.payload?.x ?? last.x)}
            />
          )}
        />
        {keys.map((k) => (
          <Area
            key={k}
            dataKey={k}
            type="monotone"
            stroke={"var(--color-" + k + ")"}
            strokeWidth={1.8}
            fill={"url(#" + id + k + ")"}
            fillOpacity={1}
            isAnimationActive={false}
            dot={false}
            activeDot={{ r: 3, strokeWidth: 1 }}
          />
        ))}
        {keys.map(
          (k) =>
            last[k] != null && (
              <ReferenceDot
                key={k}
                x={last.x}
                y={last[k]}
                r={3}
                stroke="var(--card)"
                fill={config[k].color}
              />
            ),
        )}
      </AreaChart>
    </ChartContainer>
  );
}

export function TrafficChart(
  props: Omit<Props, "config" | "label" | "format">,
) {
  return (
    <TrendChart
      {...props}
      config={trafficConfig}
      format={formatBps}
      label="Upload and download rates"
    />
  );
}
