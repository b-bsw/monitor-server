import type { MetricsResponse, HealthResult } from "@/types";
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
export type Machine = {
  Local?: MetricsResponse;
  ID: string;
  Name: string;
  Kind: string;
  Status: string;
  State: string;
  Updated: number;
  Values: Record<string, number>;
  Temperatures: Record<string, number | null> | null;
  Docker: {
    state: string;
    sampled_at?: string;
    containers: Container[] | null;
  };
};
export type Overview = {
  nodes: Machine[];
  primary: string;
  configured: boolean;
  last_success: number;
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
    : n.Status;
}
