import { formatBps, formatBytes } from "./format";

export type Reading = { x: number; [key: string]: number | null };

// Use an empty row between samples so Recharts breaks the path without
// throwing away the first valid reading after an outage.
export function breakGaps<T extends Reading>(
  rows: T[],
  interval: number,
  gap?: (row: T) => boolean,
) {
  const result: Reading[] = [];
  for (const [index, row] of rows.entries()) {
    const prior = rows[index - 1];
    if (prior && (gap?.(row) || row.x - prior.x > interval))
      result.push({ x: (row.x + prior.x) / 2 });
    result.push(row);
  }
  return result;
}

export function formatMetric(metric: string, value: number) {
  if (!Number.isFinite(value)) return "—";
  if (
    ["CPU", "RAM", "Disk", "Swap"].includes(metric) ||
    metric.startsWith("Disk /")
  )
    return value.toFixed(1) + "%";
  if (metric.endsWith(" B/s")) return formatBps(value);
  if (metric.endsWith(" bytes")) return formatBytes(Math.round(value));
  if (metric.endsWith(" GiB")) return Number(value.toFixed(2)) + " GiB";
  if (metric.endsWith(" °C")) return value.toFixed(1) + " °C";
  return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
}
