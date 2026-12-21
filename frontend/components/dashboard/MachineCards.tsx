"use client";

import { readingTime } from "@/lib/readings";
import Link from "next/link";
import type { MetricsResponse, ContainerInfo } from "@/types";
import { formatBytes } from "@/lib/format";
import { LiveLayout } from "./LiveLayout";
import { Card } from "@/components/ui/card";
import { CpuPanel } from "./CpuPanel";
import { RamPanel } from "./RamPanel";
import { UptimePanel } from "./UptimePanel";
import { DiskPanel } from "./DiskPanel";
import { NetPanel } from "./NetPanel";
import { ProcessesPanel } from "./ProcessesPanel";
import { DockerPanel } from "./DockerPanel";

type Report = {
  network?: MetricsResponse["network"];
  Host: MetricsResponse["host"];
  CPU: MetricsResponse["cpu"];
  RAM: MetricsResponse["ram"];
  Load: MetricsResponse["load"];
  Swap: MetricsResponse["swap"];
  Temperature: MetricsResponse["cpu_temp"];
  Uptime: MetricsResponse["uptime"];
  disk_health?: MetricsResponse["disk_health"];
  Disks: MetricsResponse["disks"];
  Processes: MetricsResponse["processes"];
  Containers: ContainerInfo[] | null;
  Errors: Record<string, string>;
  Extra: {
    cores?: number[];
    network?: Array<{
      interface: string;
      "in bytes": number;
      "out bytes": number;
      "in B/s"?: number;
      "out B/s"?: number;
    }>;
  };
};
export type Source = {
  Updated?: number;
  Seen?: number;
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

export function MachineCards({
  machine: n,
  tv = false,
}: {
  machine: Source;
  tv?: boolean;
}) {
  const r = n.Report as Report | undefined;
  const p = n.Resource;
  const sampleKey = readingTime(n) ?? n;
  const inventoryKey = n.Updated ? n.Updated * 1000 : n;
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
  const network =
    r?.network ??
    r?.Extra?.network
      ?.filter((row) => row["in B/s"] != null && row["out B/s"] != null)
      .map((row) => ({
        interface: row.interface,
        sample_ms: (n.Seen || n.Updated || 0) * 1000 || undefined,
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
    <div className="space-y-4">
      {!tv && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400">
          <h1 className="monitor-heading wrap-anywhere" dir="auto">
            {n.Name || n.ID}
          </h1>
          <span className="wrap-anywhere">{n.ID}</span>
          {n.Parent && n.Kind !== "node" && (
            <Link
              className="hover:text-white"
              href={
                "/dashboard?node=" + n.ID.split(".")[0] + ".node." + n.Parent
              }
            >
              Host · {n.Parent} ↗
            </Link>
          )}
          <span className={active ? "text-emerald-400" : "text-amber-400"}>
            {n.Status}
          </span>
          {n.Agent && <span>Agent {n.Agent}</span>}
        </div>
      )}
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
        <LiveLayout
          tv={tv}
          machineId={n.ID}
          cpuInfo={
            active
              ? (r?.CPU ??
                (p?.MaxCPU && cpu != null
                  ? { cores: Number(p.MaxCPU), usage_percent: cpu }
                  : undefined))
              : undefined
          }
          temperature={active ? r?.Temperature : undefined}
          perCore={active && !r?.Errors?.cores ? r?.Extra?.cores : undefined}
          cpu={
            cpu != null ? (
              <CpuPanel
                sampleKey={
                  r?.CPU?.cores && !r.Errors?.cpu ? sampleKey : inventoryKey
                }
                cpu={{
                  usage_percent: cpu,
                  cores: r?.CPU?.cores || Number(p?.MaxCPU) || 0,
                }}
                load={!r?.Errors?.load ? r?.Load : undefined}
                temp={r?.Temperature}
              />
            ) : (
              <Missing name="CPU" />
            )
          }
          memory={
            ram != null && memory ? (
              <RamPanel
                sampleKey={memory === r?.RAM ? sampleKey : inventoryKey}
                ram={memory}
                swap={!r?.Errors?.swap ? r?.Swap : undefined}
              />
            ) : (
              <Missing name="Memory" />
            )
          }
          uptime={
            uptime ? (
              <UptimePanel uptime={uptime} host={r?.Host} />
            ) : (
              <Missing name="Uptime" />
            )
          }
          interfaces={active ? network : undefined}
          network={
            network?.length ? (
              <NetPanel network={network} sampleKey={sampleKey} />
            ) : p && active && n.Kind !== "node" ? (
              <>
                <p className="text-xs text-muted-foreground mb-3">
                  Network · cumulative
                </p>
                <p className="text-lg font-semibold">
                  ↑ {formatBytes(Number(p.NetOut))} · ↓{" "}
                  {formatBytes(Number(p.NetIn))}
                </p>
              </>
            ) : (
              <Missing name="Network" />
            )
          }
          filesystems={r?.Disks}
          diskHealth={active ? r?.disk_health : undefined}
          disk={
            disks.length ? (
              <DiskPanel disks={disks} />
            ) : capacity > 0 ? (
              <>
                <p className="text-xs text-muted-foreground mb-3">
                  Disk · allocated
                </p>
                <p className="text-lg font-semibold">{formatBytes(capacity)}</p>
              </>
            ) : (
              <Missing name="Disk" />
            )
          }
          containers={
            r?.Containers ? (
              <DockerPanel
                containers={r.Containers}
                refreshing={false}
                error={null}
              />
            ) : null
          }
          processes={
            r?.Processes?.length ? (
              <ProcessesPanel processes={r.Processes} />
            ) : null
          }
          footer={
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
          }
        />
      )}
    </div>
  );
}

function Missing({ name }: { name: string }) {
  return <p className="text-xs text-muted-foreground">{name} · unavailable</p>;
}
