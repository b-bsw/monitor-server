import type { MetricsResponse, ServicesResponse } from "@/types";

export const FRESH_SECONDS = 20;

export function readingAge(now: number, updated?: number) {
  const seconds = updated
    ? Math.max(0, Math.floor((now - updated) / 1000))
    : null;
  return { seconds, stale: seconds !== null && seconds > FRESH_SECONDS };
}

type SourceTime = { Agent?: string; Seen?: number; Updated?: number };

export function readingTime(n: SourceTime) {
  const seconds = n.Agent === "connected" && n.Seen ? n.Seen : n.Updated;
  return seconds ? seconds * 1000 : undefined;
}

// Go encodes nil slices as null, including on hosts without Docker or disks.
function rows<T>(value: T[] | null, valid: (item: T) => boolean) {
  return (
    value === null ||
    (Array.isArray(value) && value.every((item) => item != null && valid(item)))
  );
}

export function isMetrics(value: unknown): value is MetricsResponse {
  const m = value as MetricsResponse | null;
  return (
    !!m &&
    Number.isFinite(m.cpu?.usage_percent) &&
    Number.isFinite(m.cpu.cores) &&
    (m.cpu.per_core == null ||
      (Array.isArray(m.cpu.per_core) &&
        m.cpu.per_core.every(Number.isFinite))) &&
    [
      m.ram?.used_percent,
      m.ram?.used,
      m.ram?.total,
      m.uptime?.days,
      m.uptime?.hours,
      m.uptime?.minutes,
    ].every(Number.isFinite) &&
    (!m.load ||
      [m.load.load1, m.load.load5, m.load.load15].every(Number.isFinite)) &&
    (!m.cpu_temp?.available || Number.isFinite(m.cpu_temp.celsius)) &&
    (!m.swap?.total || Number.isFinite(m.swap.used_percent)) &&
    (m.ram.speed?.rates_mts == null ||
      (Array.isArray(m.ram.speed.rates_mts) &&
        m.ram.speed.rates_mts.every(Number.isFinite))) &&
    (m.host?.local_ips == null || Array.isArray(m.host.local_ips)) &&
    rows(
      m.processes,
      (p) => Number.isFinite(p.cpu_percent) && typeof p.name === "string",
    ) &&
    rows(
      m.disks,
      (d) => Number.isFinite(d.used_percent) && typeof d.path === "string",
    ) &&
    rows(
      m.network,
      (n) =>
        typeof n.interface === "string" &&
        Number.isFinite(n.send_rate_bps) &&
        Number.isFinite(n.recv_rate_bps),
    )
  );
}

export function isServices(value: unknown): value is ServicesResponse {
  const s = value as ServicesResponse | null;
  return (
    !!s &&
    !!s.errors &&
    rows(
      s.containers,
      (c) =>
        typeof c.name === "string" &&
        typeof c.status === "string" &&
        (c.ports == null || Array.isArray(c.ports)),
    ) &&
    rows(
      s.health,
      (h) =>
        typeof h.name === "string" &&
        typeof h.url === "string" &&
        typeof h.healthy === "boolean",
    )
  );
}
