import type { HostInfo, MetricsResponse, HealthResult } from "@/types";
export type Container = {
  name: string;
  status: string;
  health: string;
  cpu_percent: number | null;
  memory_mib: number | null;
  network: {
    rx_bytes_per_second: number | null;
    tx_bytes_per_second: number | null;
  };
};
export type Capacity = {
  total_bytes?: number;
  used_bytes?: number;
  free_bytes?: number;
  used_percent?: number;
};
export type Filesystem = Capacity & {
  path: string;
  device?: string;
  filesystem?: string;
  inodes_total?: number;
  inodes_free?: number;
};
export type Hardware = {
  cpu_per_core_percent?: (number | null)[];
  cpu_details?: {
    model?: string;
    arch?: string;
    mhz?: number;
    sockets?: number;
    physical?: number;
    logical?: number;
    caches?: string[];
  };
  load_average?: { load1?: number; load5?: number; load15?: number };
  ram?: {
    free_bytes?: number;
    speed?: { rates_mts?: number[]; rated?: boolean };
  };
  disk?: { free_gib?: number };
  swap?: Capacity;
  filesystems?: Filesystem[];
};
export type Machine = {
  Hardware?: Hardware;
  Local?: MetricsResponse;
  ID: string;
  Name: string;
  Kind: string;
  Status: string;
  State: string;
  Updated: number;
  UptimeSeconds?: number | null;
  Source?: "local" | "live" | "snapshot" | "stale";
  Values: Record<string, number>;
  Temperatures: Record<string, number | null> | null;
  Docker: {
    state: string;
    sampled_at?: string;
    source?: "live" | "snapshot";
    status_sampled_at?: string;
    containers: Container[] | null;
  };
};
export type Overview = {
  nodes: Machine[];
  primary: string;
  configured: boolean;
  last_success: number;
  live_source?: "stream" | "live" | "snapshot" | "stale";
  live_last_success?: number;
  live_error?: string;
  error: string;
  health: HealthResult[] | null;
  alerts: {
    Key: string;
    Label: string;
    Value: number;
    Flag: boolean;
    Threshold: number;
  }[];
};
export function vmid(n: Machine) {
  return n.Name.match(/-(?:CT|VM)(\d+)$/i)?.[1];
}
export function hostName(host: HostInfo) {
  return host.container &&
    /^(?:[0-9a-f]{12}|[0-9a-f]{64})$/i.test(host.hostname)
    ? "Monitor Server"
    : host.hostname;
}
export function machineName(n: Machine) {
  return n.Name.replace(/-(CT|VM)\d+$/i, "") || n.Name;
}
export function kindLabel(n: Machine) {
  return n.Kind;
}
export function displayID(n: Machine) {
  return [n.Kind, vmid(n)].filter(Boolean).join(" ");
}
export function machineKeywords(n: Machine) {
  return [n.Name, n.ID, n.Status, n.State, displayID(n)];
}
export function machineGroups(machines: Machine[]) {
  return ["Host", "VM", "LXC", "Linux"]
    .map((heading) => ({
      heading,
      items: machines.filter((n) => n.Kind === heading),
    }))
    .filter((g) => g.items.length);
}
export function status(n: Machine) {
  return n.Status === "up"
    ? n.State === "fresh"
      ? "online"
      : n.State
    : n.Status || (n.State === "stale" ? "stale" : "missing");
}

export function sourceLabel(n: Machine) {
  if (n.Source === "local" || n.Local) return "Local";
  if (n.Source === "live") return "Live";
  if (n.Source === "stale" || n.State === "stale") return "Stale";
  return "Snapshot";
}

export function uptimeLabel(n: Machine) {
  const seconds = n.UptimeSeconds;
  if (
    n.Status !== "up" ||
    !["fresh", "partial"].includes(n.State) ||
    seconds == null ||
    !Number.isSafeInteger(seconds) ||
    seconds < 0
  )
    return "—";
  const days = Math.floor(seconds / 86400);
  const pad = (part: number) => String(Math.floor(part)).padStart(2, "0");
  return (
    (days ? days + "d " : "") +
    pad((seconds % 86400) / 3600) +
    "h " +
    pad((seconds % 3600) / 60) +
    "m " +
    pad(seconds % 60) +
    "s"
  );
}
