"use client";

import { useEffect, useState } from "react";
import type { StorageView } from "../components/fleet/storageModel";
import type { InventoryNode } from "../components/fleet/inventory";
import { defaults } from "../components/machines/model";
import { dailyPower, machines, power, sample } from "./samples";

// These exports replace the three network-facing modules only in demo/tsconfig.json.
export const getToken = () => "demo";
export const isTokenExpired = (token: string) => token !== getToken();
export const refreshToken = async (signal?: AbortSignal) => (signal?.aborted ? null : getToken());
export function clearToken() {}

const started = Date.now();
function snapshot(machine: (typeof machines)[number], now: number) {
  const scenario =
    machine.Kind === "qemu" ? "High load" : machine.ID === "local" ? "Service outage" : "Normal";
  return sample(machine, scenario, Math.floor((now - started) / 1000));
}

const pool = {
  Cluster: "lab",
  Hosts: ["pve"],
  Type: "lvmthin",
  Name: "local-lvm",
  Shared: false,
  Status: "available",
  capacity: { total: 500 * 2 ** 30, used: 400 * 2 ** 30 },
};

function pods(machine: (typeof machines)[number]) {
  if (machine.Kind !== "linux" && machine.Kind !== "qemu") return [];
  const running = machine.Kind === "qemu";
  return [
    {
      id: "718be029bc19",
      name: "worker",
      image: "worker:2",
      running,
      status: running ? "Running" : "Exited (1)",
      ports: ["8081 → 80/tcp"],
    },
  ];
}

function noReport(machine: (typeof machines)[number]) {
  if (machine.Status === "stopped") return "stopped";
  if (machine.ID === "lab.qemu.105") return "Agent required";
}

function inventory(storage: boolean, now: number): StorageView {
  return {
    pools: storage ? [pool] : undefined,
    nodes: machines.map((machine): StorageView["nodes"][number] => {
      const missing = noReport(machine);
      const n: InventoryNode = { ...machine, sources: {}, unavailable: {} };
      const { metrics, services } = snapshot(machine, now);
      const capacity = machine.Kind === "qemu" ? { total: 48 * 2 ** 30 } : undefined;
      if (missing)
        return {
          ...n,
          unavailable: { machine: missing },
          capacity: storage ? capacity : undefined,
        };
      if (storage) {
        n.sources.filesystems = machine.ID;
        if (metrics.disk_health) n.sources.devices = machine.ID;
        else n.unavailable.devices = "unsupported";
        return {
          ...n,
          filesystems: metrics.disks,
          devices: metrics.disk_health?.devices,
          capacity,
        };
      }
      n.sources.docker = machine.ID;
      n.docker = services.containers.map((c) => ({
        ...c,
        ports: c.ports.map(
          (p) => p.host_ip + ":" + p.host_port + " → " + p.internal + "/" + p.proto,
        ),
      }));
      if (machine.ID === "local") n.unavailable.podman = "Agent required";
      else {
        n.sources.podman = machine.ID;
        n.podman = pods(machine);
      }
      return n;
    }),
  };
}

function node(machine: (typeof machines)[number], now: number) {
  const { metrics: m, services } = snapshot(machine, now);
  const seconds = Math.floor(now / 1000);
  if (noReport(machine))
    return {
      ...machine,
      Agent: "",
      Updated: seconds,
      Seen: 0,
      Values: {},
      Resource: { MaxDisk: 48 * 2 ** 30 },
    };
  const ports = services.containers.filter((c) => c.running).flatMap((c) => c.ports);
  const failed = services.health.filter((check) => !check.healthy).length;
  return {
    Parent: "",
    Cluster: "",
    ...machine,
    Agent: "connected",
    Seen: seconds,
    Updated: seconds,
    Values: {
      CPU: m.cpu.usage_percent,
      RAM: m.ram.used_percent,
      Disk: m.disks[0].used_percent,
      Containers: services.containers.length + pods(machine).length,
      Ports: ports.length,
      "Failed services": failed,
      "Disk /": m.disks[0].used_percent,
      "Disk /mnt/data": m.disks[1].used_percent,
    },
    Report: {
      Host: m.host,
      CPU: m.cpu,
      RAM: m.ram,
      Load: m.load,
      Temperature: m.cpu_temp,
      Swap: m.swap,
      Uptime: m.uptime,
      Disks: m.disks,
      Processes: m.processes,
      Containers: services.containers,
      Ports: ports,
      Checks: services.health,
      Services: services.systemd,
      Errors: m.errors,
      Extra: { cores: m.cpu.per_core, network: m.network, podman: pods(machine) },
      network: m.network,
      disk_health: m.disk_health,
    },
  };
}

function history(now: number, hours: number, busy: boolean) {
  const range = (Avg: number) => ({ Avg, Min: Avg - 2, Max: Avg + 2 });
  const minutes = Math.min(168, hours) * 60;
  return Array.from({ length: minutes }, (_, i) => ({
    Time: (Math.floor(now / 60000) - minutes + i) * 60,
    Values: {
      CPU: range((busy ? 91 : 32) + 6 * Math.sin(i / 12)),
      RAM: range((busy ? 88 : 59) + 3 * Math.sin(i / 57)),
      Disk: range(42),
    },
  }));
}

// Edits live only in the current browser tab and disappear on reload.
const settings = new Map<string, unknown>();
function read(path: string, options: RequestInit) {
  const { pathname, searchParams } = new URL(path, "https://demo.invalid");
  if (!path.startsWith("/api/")) throw new Error("Unavailable in demo mode");
  const now = Date.now();
  if (pathname === "/api/settings/tv" || pathname.startsWith("/api/settings/dashboard/")) {
    if (options.method === "DELETE") settings.delete(path);
    if (options.method === "PUT") {
      const { version, settings: values } = JSON.parse(String(options.body));
      settings.set(path, {
        version: version + 1,
        settings: values,
        source: searchParams.has("node") ? "node" : "shared",
      });
    }
    if (settings.has(pathname) || settings.has(path))
      return settings.get(path) ?? settings.get(pathname);
    if (pathname === "/api/settings/tv")
      return { version: 1, settings: { nodes: [], rotate: false, interval_seconds: 30 } };
    return { version: 0, source: "builtin", settings: { cards: [] } };
  }
  if (pathname === "/api/settings/machines") return { version: 1, settings: defaults };
  if (pathname === "/api/nodes") return machines;
  if (pathname === "/api/overview/storage") return inventory(true, now);
  if (pathname === "/api/overview/containers") return inventory(false, now);
  if (pathname === "/api/overview")
    return {
      nodes: machines.map((machine) => node(machine, now)),
      clusters: { lab: { Storage: [], Details: {}, Error: "" } },
      alerts: [{ Machine: machines[0].Name, Service: "File server", Status: "HTTP 503" }],
      error: "",
    };
  if (pathname === "/api/power") return power(72, Math.floor(now / 1000));
  if (pathname === "/api/power/history") return dailyPower(72, now);
  const [, , , id, section] = pathname.split("/");
  const machine = machines.find((m) => m.ID === id);
  if (machine && pathname.startsWith("/api/nodes/")) {
    if (section === "connections") return [];
    if (section === "history")
      return history(now, Number(searchParams.get("hours")), machine.Kind === "qemu");
    if (!section) return node(machine, now);
  }
  throw new Error("Unavailable in demo mode");
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  options.signal?.throwIfAborted();
  return read(path, options) as T;
}

export function useData<T>(path: string, ms: number | ((value?: T) => number) = 1000) {
  const [result, setResult] = useState<{ path: string; data?: T; error?: string }>();
  useEffect(() => {
    if (!path) return;
    let timer: ReturnType<typeof setTimeout>;
    function update() {
      try {
        const data = read(path, {}) as T;
        setResult({ path, data });
        timer = setTimeout(update, typeof ms === "function" ? ms(data) : ms);
      } catch {
        setResult({ path, error: "Unavailable in demo mode" });
      }
    }
    timer = setTimeout(update, 0);
    return () => clearTimeout(timer);
  }, [path, ms]);
  return result?.path === path ? result : { path };
}

export function useMetrics() {
  const [data, setData] = useState<ReturnType<typeof snapshot> & { lastUpdated: Date }>();
  function update() {
    const now = Date.now();
    setData({ ...snapshot(machines[0], now), lastUpdated: new Date(now) });
  }
  useEffect(() => {
    const initial = setTimeout(update, 0);
    const timer = setInterval(update, 1000);
    return () => {
      clearTimeout(initial);
      clearInterval(timer);
    };
  }, []);
  return {
    ...data,
    services: data?.services ?? null,
    status: "live" as const,
    error: null,
    reconnect: update,
    refreshDocker: async () => update(),
    dockerRefreshing: false,
    dockerError: null,
  };
}

export function usePing() {
  const [running, setRunning] = useState(false);
  const [sent, setSent] = useState(0);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setSent((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, [running]);
  const count = Math.min(60, sent);
  const latencies = Array.from({ length: count }, (_, i) => 12 + Math.sin(sent - count + i) * 4);
  return {
    running,
    sent,
    latencies,
    loss: 0,
    current: latencies.at(-1) ?? null,
    min: count ? Math.min(...latencies) : null,
    max: count ? Math.max(...latencies) : null,
    avg: count ? latencies.reduce((a, b) => a + b, 0) / count : null,
    start: () => {
      setSent(1);
      setRunning(true);
    },
    stop: () => setRunning(false),
  };
}
