"use client";

import Link from "next/link";
import type { MetricsResponse, ContainerInfo } from "@/types";
import { formatBytes } from "@/lib/format";
import { Card } from "./LocalDashboard";
import { CpuPanel } from "./CpuPanel";
import { RamPanel } from "./RamPanel";
import { UptimePanel } from "./UptimePanel";
import { DiskPanel } from "./DiskPanel";
import { NetPanel } from "./NetPanel";
import { ProcessesPanel } from "./ProcessesPanel";
import { DockerPanel } from "./DockerPanel";

type Report = {
  Host: MetricsResponse["host"];
  CPU: MetricsResponse["cpu"];
  RAM: MetricsResponse["ram"];
  Load: MetricsResponse["load"];
  Swap: MetricsResponse["swap"];
  Temperature: MetricsResponse["cpu_temp"];
  Uptime: MetricsResponse["uptime"];
  Disks: MetricsResponse["disks"];
  Processes: MetricsResponse["processes"];
  Containers: ContainerInfo[] | null;
  Errors: Record<string, string>;
  Extra: {
    network?: Array<{
      interface: string;
      "in bytes": number;
      "out bytes": number;
      "in B/s"?: number;
      "out B/s"?: number;
    }>;
  };
};
type Source = {
  ID: string;
  Name: string;
  Status: string;
  Parent: string;
  Kind: string;
  Agent: string;
  Values: Record<string, number>;
  Resource?: Record<string, unknown>;
  Report?: Record<string, unknown>;
};

export function MachineCards({ machine: n }: { machine: Source }) {
  const r = n.Report as Report | undefined;
  const p = n.Resource;
  const active = ["running", "online"].includes(n.Status);
  const target = "/dashboard?node=" + encodeURIComponent(n.ID) + "&tab=";
  const cpu = n.Values.CPU;
  const ram = n.Values.RAM;
  const total = Number(p?.MaxMem);
  const used = Number(p?.Mem);
  const capacity = Number(p?.MaxDisk);
  const seconds = Number(p?.Uptime);
  const uptime =
    r?.Uptime && !r.Errors?.uptime
      ? r.Uptime
      : active && seconds > 0
        ? {
            seconds,
            days: Math.floor(seconds / 86400),
            hours: Math.floor(seconds / 3600) % 24,
            minutes: Math.floor(seconds / 60) % 60,
          }
        : null;
  const network = r?.Extra?.network
    ?.filter(
      (row) =>
        row.interface !== "lo" &&
        row["in B/s"] != null &&
        row["out B/s"] != null,
    )
    .map((row) => ({
      interface: row.interface,
      bytes_recv: row["in bytes"],
      bytes_sent: row["out bytes"],
      send_rate_bps: row["out B/s"]!,
      recv_rate_bps: row["in B/s"]!,
    }));
  const memory =
    r?.RAM?.total && !r.Errors?.ram
      ? r.RAM
      : total > 0
        ? { total, used, free: Math.max(0, total - used), used_percent: ram }
        : null;
  const disks = r?.Disks?.length
    ? r.Disks
    : n.Values.Disk != null && capacity > 0
      ? [
          {
            path: "Proxmox",
            total: capacity,
            used: Number(p?.Disk),
            free: capacity - Number(p?.Disk),
            used_percent: n.Values.Disk,
          },
        ]
      : [];
  return (
    <div className="max-w-5xl mx-auto px-4 py-4 space-y-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400">
        <h1 className="text-sm font-medium text-white">{n.Name || n.ID}</h1>
        <span>{n.ID}</span>
        {n.Parent && n.Kind !== "node" && (
          <Link
            className="hover:text-white"
            href={"/dashboard?node=" + n.ID.split(".")[0] + ".node." + n.Parent}
          >
            Host · {n.Parent} ↗
          </Link>
        )}
        <span className={active ? "text-emerald-400" : "text-amber-400"}>
          {n.Status}
        </span>
        {n.Agent && <span>Agent {n.Agent}</span>}
      </div>
      {!active && !r ? (
        <Card>
          <p className="text-sm text-zinc-400">
            Live metrics unavailable · {n.Status}
          </p>
          <Link className="text-xs text-blue-400" href={target + "History"}>
            View history →
          </Link>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Card>
              {cpu != null ? (
                <CpuPanel
                  cpu={{
                    usage_percent: cpu,
                    cores: r?.CPU?.cores || Number(p?.MaxCPU) || 0,
                  }}
                  load={!r?.Errors?.load ? r?.Load : undefined}
                  temp={r?.Temperature}
                />
              ) : (
                <Missing name="CPU" />
              )}
            </Card>
            <Card>
              {ram != null && memory ? (
                <RamPanel
                  ram={memory}
                  swap={!r?.Errors?.swap ? r?.Swap : undefined}
                />
              ) : (
                <Missing name="Memory" />
              )}
            </Card>
            <Card>
              {uptime ? (
                <UptimePanel uptime={uptime} host={r?.Host} />
              ) : (
                <Missing name="Uptime" />
              )}
            </Card>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Card>
              {network?.length ? (
                <NetPanel network={network} />
              ) : p && active && n.Kind !== "node" ? (
                <>
                  <p className="text-xs text-zinc-500 mb-3">
                    Network · cumulative
                  </p>
                  <p className="text-lg font-semibold">
                    ↑ {formatBytes(Number(p.NetOut))} · ↓{" "}
                    {formatBytes(Number(p.NetIn))}
                  </p>
                </>
              ) : (
                <Missing name="Network" />
              )}
            </Card>
            <Card>
              {disks.length ? (
                <DiskPanel disks={disks} />
              ) : capacity > 0 ? (
                <>
                  <p className="text-xs text-zinc-500 mb-3">Disk · allocated</p>
                  <p className="text-lg font-semibold">
                    {formatBytes(capacity)}
                  </p>
                </>
              ) : (
                <Missing name="Disk" />
              )}
            </Card>
          </div>
          {r && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {r.Containers && (
                <Card>
                  <DockerPanel
                    containers={r.Containers}
                    refreshing={false}
                    error={null}
                  />
                </Card>
              )}
              {r.Processes?.length > 0 && (
                <Card
                  className={r.Containers ? "sm:col-span-2" : "sm:col-span-3"}
                >
                  <ProcessesPanel processes={r.Processes} />
                </Card>
              )}
            </div>
          )}
          <Card>
            <div className="flex flex-wrap gap-4 text-xs text-zinc-400">
              {Object.entries({
                Ports: "Ports",
                Connections: "Ports",
                Containers: "Containers",
                "Failed services": "Services",
              }).map(
                ([key, tab]) =>
                  n.Values[key] != null && (
                    <Link
                      key={key}
                      className="hover:text-white"
                      href={target + tab}
                    >
                      {key} · {n.Values[key]}
                    </Link>
                  ),
              )}
              <Link
                className="ml-auto hover:text-white"
                href={target + "Summary"}
              >
                All details →
              </Link>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

function Missing({ name }: { name: string }) {
  return <p className="text-xs text-zinc-500">{name} · unavailable</p>;
}
