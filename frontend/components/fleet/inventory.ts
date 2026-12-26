import { kindLabel, machineKeywords, type Machine } from "../machines/model";

export type Runtime = "docker" | "podman";
export type Container = {
  id: string;
  name: string;
  image: string;
  status: string;
  running: boolean;
  ports: string[];
};

export type InventoryNode = Machine & {
  sources: Record<string, string>;
  unavailable: Record<string, string>;
  docker?: Container[];
  podman?: Container[];
};

export type Filters = {
  query: string;
  cluster: string;
  host: string;
  kind: string;
  runtime: string;
  status: string;
  issues: boolean;
};

export const initialFilters: Filters = {
  query: "",
  cluster: "",
  host: "",
  kind: "",
  runtime: "",
  status: "",
  issues: false,
};

export function hostKey(cluster: string, host: string) {
  return cluster + " / " + host;
}

export function matchesScope(n: Machine, f: Filters) {
  return (
    (!f.kind || kindLabel(n) === f.kind) &&
    (!f.cluster || n.Cluster === f.cluster) &&
    (!f.host || hostKey(n.Cluster ?? "", n.Parent || n.Name) === f.host)
  );
}

export function matchesText(query: string, ...fields: string[]) {
  return fields.join(" ").toLowerCase().includes(query.trim().toLowerCase());
}

export const labels: Record<string, string> = {
  docker: "Docker",
  podman: "Podman",
  filesystems: "Filesystems",
  devices: "Disks",
  machine: "Machine",
};

export function coverage(nodes: InventoryNode[], f: Filters) {
  if (f.issues || (f.status && f.status !== "Unavailable")) return [];
  return nodes
    .filter((n) => matchesScope(n, f))
    .flatMap((n) => {
      const reasons = Object.entries(n.unavailable)
        .filter(([key]) => !f.runtime || key === "machine" || key === f.runtime)
        .map(([key, reason]) => labels[key] + " · " + reason);
      return reasons.length &&
        matchesText(f.query, ...machineKeywords(n), ...reasons)
        ? [{ n, reasons }]
        : [];
    });
}

export function containerRows(nodes: InventoryNode[], f: Filters) {
  const runtimes: Runtime[] = ["docker", "podman"];
  return nodes
    .filter((n) => matchesScope(n, f))
    .flatMap((n) =>
      runtimes
        .filter(
          (runtime) =>
            (!f.runtime || f.runtime === runtime) && n.sources[runtime],
        )
        .flatMap((runtime) =>
          (n[runtime] ?? [])
            .filter(
              (c) =>
                (!f.issues || !c.running) &&
                (!f.status ||
                  f.status === (c.running ? "Running" : "Stopped")) &&
                matchesText(
                  f.query,
                  ...machineKeywords(n),
                  runtime,
                  c.name,
                  c.id,
                  c.image,
                  c.status,
                  ...c.ports,
                ),
            )
            .map((c) => ({ n, runtime, c })),
        ),
    );
}
