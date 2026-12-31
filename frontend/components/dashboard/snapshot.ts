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

// The same upstream sample can appear in both history and the live snapshot.
export function series(n: Machine, points: HistoryPoint[], metric: string) {
  const current = n.Values[metric];
  if (current == null || !live(n)) return [];
  return [
    ...points.flatMap((p) =>
      p.Time < n.Updated && p.Values[metric]?.Avg != null
        ? [p.Values[metric].Avg]
        : [],
    ),
    current,
  ];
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
