import type {
  Capacity,
  Filesystem,
  Machine,
  Hardware,
  MemorySpeed,
} from "../machines/model";
import { live } from "../fleet/inventory";

export type HardwarePanel = "cpu" | "memory" | "disk";

const metrics = {
  cpu: ["CPU"],
  memory: ["RAM", "RAM used bytes", "RAM total bytes"],
  disk: ["Disk", "Disk used GiB", "Disk total GiB"],
};

export function historyHref(node: Machine, panel: HardwarePanel) {
  const keys = metrics[panel];
  const metric = keys.find((key) => node.Values[key] != null) ?? keys[0];
  return (
    "/dashboard?node=" +
    encodeURIComponent(node.ID) +
    "&tab=History&metric=" +
    encodeURIComponent(metric)
  );
}

export function hasHardware(node: Machine, panel: HardwarePanel) {
  if (!live(node)) return false;
  if (node.Local) {
    const key = panel === "memory" ? "ram" : panel;
    return (
      !node.Local.errors?.[key] &&
      (panel !== "disk" || !!node.Local.disks?.length)
    );
  }
  if (metrics[panel].some((key) => node.Values[key] != null)) return true;
  const h = node.Hardware;
  switch (panel) {
    case "cpu":
      return !!(
        h?.cpu_per_core_percent?.length ||
        h?.cpu_details ||
        h?.load_average
      );
    case "memory":
      return !!(h?.ram || h?.swap);
    case "disk":
      return !!(h?.disk || h?.filesystems?.length);
  }
}

export function validPercent(value?: number | null): value is number {
  return value != null && Number.isFinite(value) && value >= 0 && value <= 100;
}

export function isCpuSensor(name: string) {
  return /^(cpu|coretemp|core[ _-]?\d|package|k10temp|zenpower|x86_pkg_temp|soc[_-]thermal|tctl|tdie)/i.test(
    name,
  );
}

export function temperatureHost(node: Machine) {
  const cpu = node.Hardware?.cpu_details;
  if (cpu?.temperature_scope !== "pve_host") return;
  return {
    id: cpu.temperature_host_id,
    name: cpu.temperature_host_name,
    sampledAt: cpu.temperature_sampled_at,
  };
}

export function cpuReadings(node: Machine) {
  const local = node.Local;
  if (local) {
    const { cpu, cpu_temp: temp, errors } = local;
    return {
      usage: cpu.usage_percent,
      temperature: temp?.available ? temp.celsius : undefined,
      cores: errors?.cores ? undefined : cpu.per_core,
      details: {
        ...cpu.details,
        model: cpu.details?.model || local.host?.cpu_model,
        logical: cpu.cores,
      },
      times: cpu.details?.times,
      load: errors?.load ? undefined : local.load,
      sensors: temp?.sensors?.length
        ? temp.sensors
        : temp?.available
          ? [{ name: "Reported temperature", celsius: temp.celsius }]
          : [],
    };
  }
  const h = node.Hardware;
  const cpu = h?.cpu_details;
  // Older feeds have only the system-wide temperature map. Keep non-CPU
  // sensors on the machine temperature card.
  const sensors = cpu?.temperatures_c
    ? Object.entries(cpu.temperatures_c)
    : h?.inventory || cpu?.temperature_scope
      ? []
      : Object.entries(node.Temperatures ?? {}).filter(([key]) =>
          isCpuSensor(key),
        );
  return {
    usage: node.Values.CPU,
    temperature: cpu?.temperature_c,
    cores: h?.cpu_per_core_percent,
    details: h?.cpu_details,
    times: cpu?.breakdown_percent,
    load: h?.load_average,
    sensors: sensors
      .filter(
        ([name, value]) =>
          !(name.toLowerCase() === "cpu" && value === cpu?.temperature_c),
      )
      .map(([name, celsius]) => ({
        name,
        celsius,
      })),
  };
}

function capacity({
  total,
  used,
  free,
  used_percent,
}: {
  total: number;
  used: number;
  free: number;
  used_percent: number;
}): Capacity {
  return {
    total_bytes: total,
    used_bytes: used,
    free_bytes: free,
    used_percent,
  };
}

export function speedLabel(speed?: MemorySpeed) {
  const type = speed?.type ?? (speed?.rated ? "rated" : undefined);
  const scope = speed?.scope === "pve_host" ? "Proxmox host" : undefined;
  return ["RAM speed", type, scope].filter(Boolean).join(" · ");
}

export function memoryReadings(node: Machine): {
  ram: Capacity;
  speed?: MemorySpeed;
  swap?: Hardware["swap"];
} {
  const local = node.Local;
  if (local)
    return {
      ram: capacity(local.ram),
      speed: local.ram.speed,
      swap:
        local.errors?.swap || !local.swap ? undefined : capacity(local.swap),
    };
  return {
    ram: {
      used_percent: node.Values.RAM,
      total_bytes: node.Values["RAM total bytes"],
      used_bytes: node.Values["RAM used bytes"],
      free_bytes: node.Hardware?.ram?.free_bytes,
      remaining_bytes: node.Hardware?.ram?.remaining_bytes,
    },
    speed: node.Hardware?.ram?.speed,
    swap: node.Hardware?.swap,
  };
}

export function filesystems(node: Machine): Filesystem[] {
  if (!node.Local) return node.Hardware?.filesystems ?? [];
  return (node.Local.disks ?? []).map((d) => ({
    ...capacity(d),
    path: d.path,
    device: d.device,
    filesystem: d.filesystem,
    inodes_free: d.inodes_free,
    inodes_total: d.inodes_total,
  }));
}

export function primaryDisk(node: Machine): Capacity {
  const bytes = (gib?: number) => (gib == null ? undefined : gib * 1024 ** 3);
  return {
    total_bytes: bytes(node.Values["Disk total GiB"]),
    used_bytes: bytes(node.Values["Disk used GiB"]),
    free_bytes: bytes(node.Hardware?.disk?.free_gib),
    used_percent: node.Values.Disk,
  };
}
