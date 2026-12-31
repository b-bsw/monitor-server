import { live, problem } from "../fleet/inventory";
import type { Machine } from "../machines/model";
import type { HealthResult } from "@/types";

export type HistoryPoint = {
  Time: number;
  Values: Record<string, { Avg: number }>;
};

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
