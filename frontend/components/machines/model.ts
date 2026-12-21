export type Machine = {
  ID: string;
  Name: string;
  Kind: string;
  Cluster?: string;
  Parent?: string;
  Status: string;
  LocalIPs?: string[];
  Sections?: string[];
  Values?: Record<string, number>;
};

export type MachinePreferences = {
  local_name: string;
  default_node: string;
  local_target: string;
};

export const defaults: MachinePreferences = {
  local_name: "",
  default_node: "local",
  local_target: "",
};

export function localLabel(hostname?: string, alias?: string) {
  const name = hostname?.trim();
  if (alias?.trim()) return alias.trim();
  if (
    !name ||
    name === "local" ||
    /^(?:[a-f0-9]{12}|[a-f0-9]{64})$/i.test(name)
  )
    return "Monitor Server";
  return name;
}

export function inventory(nodes: Machine[], alias: string) {
  const local = nodes.find((n) => n.ID === "local");
  return [
    {
      ...local,
      ID: "local",
      Kind: "backend",
      Name: localLabel(local?.Name, alias),
      Status: local?.Status ?? "",
    },
    ...nodes.filter((n) => n.ID && n.ID !== "local"),
  ];
}

export function isProxmox(n: Machine) {
  return ["node", "qemu", "lxc"].includes(n.Kind);
}

export function vmid(n: Machine) {
  if (n.Kind === "qemu" || n.Kind === "lxc") return n.ID.split(".").at(-1);
}

export function machineName(n: Machine) {
  if (n.Name && n.Name !== n.ID) return n.Name;
  if (n.Kind === "qemu") return "Virtual machine";
  if (n.Kind === "lxc") return "Container";
  return n.ID.split(".").at(-1) || n.ID;
}

export function kindLabel(n: Machine) {
  if (n.ID === "local") return "Local";
  if (n.Kind === "node") return "Host";
  if (n.Kind === "qemu") return "VM";
  if (n.Kind === "lxc") return "LXC";
  return "Linux";
}

export function displayID(n: Machine) {
  return [kindLabel(n), vmid(n)].filter(Boolean).join(" ");
}

export function machineKeywords(n: Machine) {
  return [
    machineName(n),
    n.Name,
    n.ID,
    displayID(n),
    n.Cluster,
    n.Parent,
    n.Kind,
    n.Status,
    ...(n.LocalIPs ?? []),
    isProxmox(n) ? "proxmox" : "",
  ].filter((v): v is string => !!v);
}

const natural = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

export function compareNames(a: Machine, b: Machine) {
  return (
    natural.compare(a.Name || a.ID, b.Name || b.ID) || a.ID.localeCompare(b.ID)
  );
}

export function machineGroups(machines: Machine[]) {
  const local: Machine[] = [],
    linux: Machine[] = [];
  const clusters = new Map<string, Machine[]>();
  for (const n of machines) {
    if (n.ID === "local") local.push(n);
    else if (!isProxmox(n)) linux.push(n);
    else {
      const cluster = n.Cluster || n.ID.split(".")[0];
      const nodes = clusters.get(cluster) ?? [];
      nodes.push(n);
      clusters.set(cluster, nodes);
    }
  }
  const groups: { heading: string; items: Machine[] }[] = [];
  function add(heading: string, items: Machine[]) {
    if (!items.length) return;
    items.sort(
      (a, b) =>
        natural.compare(vmid(a) || machineName(a), vmid(b) || machineName(b)) ||
        a.ID.localeCompare(b.ID),
    );
    groups.push({ heading, items });
  }
  add("Local", local);
  for (const cluster of [...clusters.keys()].sort(natural.compare)) {
    const nodes = clusters.get(cluster)!;
    add(
      "Proxmox · " + cluster,
      nodes.filter((n) => n.Kind === "node"),
    );
    add(
      "Virtual machines · " + cluster,
      nodes.filter((n) => n.Kind === "qemu"),
    );
    add(
      "LXC containers · " + cluster,
      nodes.filter((n) => n.Kind === "lxc"),
    );
  }
  add("Linux servers", linux);
  return groups;
}

// Linking combines only the navigation entry. Each source retains its own ID.
export function navigation(machines: Machine[], target: string) {
  const linked = machines.find((n) => n.ID === target && isProxmox(n));
  return {
    linked,
    choices: linked ? machines.filter((n) => n.ID !== "local") : machines,
  };
}

export function initialMachine(machines: Machine[], preferred: string) {
  return machines.some((n) => n.ID === preferred) ? preferred : "local";
}
