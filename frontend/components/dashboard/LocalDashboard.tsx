"use client";
import { UnavailablePanel } from "./PanelLabel";
import type { Machine } from "../machines/model";
import type { HealthResult } from "@/types";
import { LiveLayout } from "./LiveLayout";
import { CpuPanel } from "@/components/dashboard/CpuPanel";
import { RamPanel } from "@/components/dashboard/RamPanel";
import { NetPanel } from "@/components/dashboard/NetPanel";
import { DiskPanel } from "@/components/dashboard/DiskPanel";
import { UptimePanel } from "@/components/dashboard/UptimePanel";
import { PingPanel } from "@/components/dashboard/PingPanel";
import { DockerPanel } from "@/components/dashboard/DockerPanel";
import { HealthPanel } from "@/components/dashboard/HealthPanel";
import { ProcessesPanel } from "@/components/dashboard/ProcessesPanel";
import { SystemHealthPanel } from "@/components/dashboard/SystemHealthPanel";

export function LocalDashboard({
  node,
  score,
  health,
  tv,
}: {
  node: Machine;
  score: number | null;
  health: HealthResult[];
  tv?: boolean;
}) {
  const metrics = node.Local;
  if (!metrics) return null;
  const errors = metrics.errors ?? {};
  const processes = metrics.processes ?? [];
  return (
    <>
      <h1 className="sr-only">Local · Live</h1>
      <LiveLayout
        tv={tv}
        node={node}
        cpu={
          errors.cpu ? (
            <UnavailablePanel panel="cpu" />
          ) : (
            <CpuPanel
              cpu={metrics.cpu}
              load={errors.load ? undefined : metrics.load}
              temp={metrics.cpu_temp}
            />
          )
        }
        memory={
          errors.ram ? (
            <UnavailablePanel panel="memory" />
          ) : (
            <RamPanel
              ram={metrics.ram}
              swap={errors.swap ? undefined : metrics.swap}
            />
          )
        }
        uptime={
          errors.uptime ? (
            <UnavailablePanel panel="uptime" />
          ) : (
            <UptimePanel uptime={metrics.uptime} host={metrics.host} />
          )
        }
        interfaces={metrics.network}
        network={
          errors.network ? (
            <UnavailablePanel panel="network" />
          ) : (
            <NetPanel network={metrics.network ?? []} />
          )
        }
        disk={
          errors.disk || !metrics.disks?.length ? (
            <UnavailablePanel panel="disk" />
          ) : (
            <DiskPanel disks={metrics.disks ?? []} />
          )
        }
        ping={<PingPanel />}
        health={<HealthPanel health={health} />}
        containers={
          metrics.containers ? (
            <DockerPanel containers={metrics.containers} />
          ) : undefined
        }
        processes={
          errors.processes ? (
            <UnavailablePanel panel="processes" />
          ) : (
            <ProcessesPanel processes={processes} />
          )
        }
        footer={<SystemHealthPanel score={score} />}
      />
    </>
  );
}
