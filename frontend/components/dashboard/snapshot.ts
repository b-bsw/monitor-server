import { breakGaps } from "@/lib/chartData";
import { live, problem } from "../fleet/inventory";
import type { Machine } from "../machines/model";
import type { HealthResult } from "@/types";

export type HistoryPoint = {
  Time: number;
  uptime?: number | null;
  Values: Record<string, { Avg: number }>;
};

// Keep at most one observation per second per machine in this browser.
// A change of source or a reboot starts a new series.
export function liveWindow(
  previous: Map<string, HistoryPoint[]>,
  nodes: Machine[],
) {
  const next = new Map<string, HistoryPoint[]>();
  for (const n of nodes) {
    if (n.Source !== "live" || !live(n) || !n.Updated) continue;
    const points = previous.get(n.ID) ?? [];
    const last = points.at(-1);
    const rebooted =
      last?.uptime != null &&
      n.UptimeSeconds != null &&
      n.UptimeSeconds < last.uptime;
    const recent = rebooted
      ? []
      : points.filter((p) => p.Time > n.Updated - 60 && p.Time < n.Updated);
    const point: HistoryPoint = {
      Time: n.Updated,
      uptime: n.UptimeSeconds,
      Values: {},
    };
    for (const metric of ["CPU", "RAM", "Disk", "RX B/s", "TX B/s"]) {
      const value = n.Values[metric];
      if (value != null) point.Values[metric] = { Avg: value };
    }
    next.set(n.ID, [...recent, point]);
  }
  return next;
}

// Keep the timestamps for the plot. A missing measurement must leave a gap,
// while 0 still contributes to the peak and average.
export function metricSamples(
  n: Machine,
  points: HistoryPoint[],
  metric: string,
) {
  const current = n.Values[metric];
  if (current == null || !live(n)) return [];
  const rows = points
    .filter((p) => p.Time < n.Updated)
    .map((p) => ({
      x: p.Time,
      value: p.Values[metric]?.Avg ?? null,
    }));
  rows.push({ x: n.Updated, value: current });
  return breakGaps(rows, n.Source === "live" ? 2 : 90);
}

export function series(n: Machine, points: HistoryPoint[], metric: string) {
  return metricSamples(n, points, metric).flatMap((p) =>
    p.value == null ? [] : [p.value],
  );
}

export function healthScore(n: Machine, health: HealthResult[]) {
  if (!live(n)) return null;
  const scores = ["CPU", "RAM", "Disk"].flatMap((key) =>
    n.Values[key] == null ? [] : [100 - n.Values[key]],
  );
  const running = n.Local
    ? n.Local.containers?.map((c) => c.running)
    : n.Docker.containers
        ?.filter((c) => c.status || c.health === "unhealthy")
        .map((c) => !problem(c));
  if (running?.length)
    scores.push((100 * running.filter(Boolean).length) / running.length);
  if (health.length)
    scores.push((100 * health.filter((h) => h.healthy).length) / health.length);
  if (!scores.length) return null;
  return Math.max(
    0,
    Math.min(100, scores.reduce((s, v) => s + v, 0) / scores.length),
  );
}

// Keep RX and TX on the same time axis even when the agent skips one direction.
export function trafficSamples(node: Machine, points: HistoryPoint[]) {
  if (!live(node)) return [];
  const rows = points
    .filter((p) => p.Time < node.Updated)
    .map((p) => ({
      x: p.Time,
      rx: p.Values["RX B/s"]?.Avg ?? null,
      tx: p.Values["TX B/s"]?.Avg ?? null,
    }));
  rows.push({
    x: node.Updated,
    rx: node.Values["RX B/s"] ?? null,
    tx: node.Values["TX B/s"] ?? null,
  });
  return breakGaps(rows, node.Source === "live" ? 2 : 90);
}
