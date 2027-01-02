"use client";

import type { Reading } from "@/lib/chartData";
import { TrendChart } from "./TrendChart";

export function Sparkline({
  data,
  label,
  color,
  className,
  ceiling,
  unit = "%",
}: {
  data: number[] | Reading[];
  label: string;
  color: string;
  className: string;
  ceiling?: number;
  unit?: "%" | " ms";
}) {
  return (
    <TrendChart
      data={data.map((value, x) =>
        typeof value === "number" ? { x, value } : value,
      )}
      timeLabel={
        typeof data[0] === "number"
          ? undefined
          : (x) => new Date(x * 1000).toLocaleTimeString("en-GB")
      }
      label={label}
      config={{ value: { label, color } }}
      format={(n) => n.toFixed(1) + unit}
      className={className}
      ceiling={ceiling}
    />
  );
}
