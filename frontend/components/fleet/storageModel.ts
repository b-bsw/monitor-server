import type { DiskHealth, DiskInfo } from "@/types";
import { machineKeywords } from "../machines/model";
import {
  hostKey,
  matchesScope,
  matchesText,
  type Filters,
  type InventoryNode,
} from "./inventory";

type Capacity = { total: number; used?: number };
type Pool = {
  Cluster: string;
  Name: string;
  Type: string;
  Hosts: string[];
  Shared: boolean;
  Status: string;
  capacity?: Capacity;
};
export type StorageView = {
  nodes: (InventoryNode & {
    capacity?: Capacity;
    filesystems?: DiskInfo[];
    devices?: DiskHealth["devices"];
  })[];
  pools?: Pool[];
};

export function usage(c?: Capacity) {
  if (!c?.total || c.used == null) return undefined;
  return "used_percent" in c && typeof c.used_percent === "number"
    ? c.used_percent
    : (c.used * 100) / c.total;
}
export function level(percent?: number) {
  if (percent == null) return "Unknown";
  return percent > 90 ? "Critical" : percent > 75 ? "Warning" : "Normal";
}

export function storageRows(data: StorageView, f: Filters) {
  const matches = (status: string, ...fields: string[]) =>
    (!f.issues || status === "Warning" || status === "Critical") &&
    (!f.status || f.status === status) &&
    matchesText(f.query, ...fields);
  const nodes = data.nodes.filter((n) => matchesScope(n, f));
  const pools = (data.pools ?? []).filter(
    (p) =>
      (!f.cluster || p.Cluster === f.cluster) &&
      (!f.kind || f.kind === "Host") &&
      (!f.host ||
        p.Hosts.some((host) => hostKey(p.Cluster, host) === f.host)) &&
      matches(
        p.capacity ? level(usage(p.capacity)) : "Unavailable",
        p.Name,
        p.Cluster,
        p.Type,
        p.Status,
        ...p.Hosts,
      ),
  );
  const resources = nodes.filter(
    (n) =>
      n.capacity && matches(level(usage(n.capacity)), ...machineKeywords(n)),
  );
  const mounts = nodes.flatMap((n) =>
    (n.filesystems ?? [])
      .filter((d) =>
        matches(
          level(usage(d)),
          ...machineKeywords(n),
          d.path,
          d.device ?? "",
          d.filesystem ?? "",
        ),
      )
      .map((d) => ({ n, d })),
  );
  const devices = nodes.flatMap((n) =>
    (n.devices ?? [])
      .filter((d) =>
        matches(
          d.passed === false ? "Critical" : d.passed ? "Normal" : "Unknown",
          ...machineKeywords(n),
          d.name,
          d.model ?? "",
          d.media ?? "",
        ),
      )
      .map((d) => ({
        n,
        d,
        virtual: n.Kind === "qemu" || n.Kind === "lxc" || d.media === "Virtual",
      })),
  );
  return { pools, resources, mounts, devices };
}
