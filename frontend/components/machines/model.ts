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
export type Inodes = {
  total?: number;
  used?: number;
  free?: number;
  used_percent?: number;
};
export type MemorySpeed = {
  rates_mts?: number[];
  rated?: boolean;
  type?: string;
  scope?: string;
};
export type Capacity = {
  remaining_bytes?: number;
  available_bytes?: number;
  total_bytes?: number;
  used_bytes?: number;
  free_bytes?: number;
  used_percent?: number;
};
export type Filesystem = Capacity & {
  path: string;
  major_minor?: string;
  inodes?: Inodes;
  device?: string;
  filesystem?: string;
  inodes_total?: number;
  inodes_free?: number;
};
export type Hardware = {
  inventory?: {
    source?: string;
    scope?: string;
    state?: string;
    sampled_at?: string;
    stale_after_seconds?: number;
  };
  cpu_per_core_percent?: (number | null)[];
  cpu_details?: {
    model?: string;
    model_scope?: string;
    temperature_c?: number;
    temperatures_c?: Record<string, number | null>;
    temperature_scope?: "host" | "pve_host";
    temperature_host_id?: string;
    temperature_host_name?: string;
    temperature_sampled_at?: string;
    breakdown_percent?: Record<string, number | null>;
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
    remaining_bytes?: number;
    buffer_cache_bytes?: number;
    zfs_arc_bytes?: number;
    speed?: MemorySpeed;
  };
  disk?: {
    free_gib?: number;
    device?: string;
    filesystem?: string;
    inodes?: Inodes;
    read_bytes_per_second?: number;
    write_bytes_per_second?: number;
  };
  swap?: Capacity & { source?: string };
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
    Unit?: "%" | "°C";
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
