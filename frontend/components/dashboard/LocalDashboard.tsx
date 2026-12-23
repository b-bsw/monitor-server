"use client";
import { UnavailablePanel } from "./PanelLabel";
import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { getToken, isTokenExpired, clearToken, refreshToken } from "@/lib/auth";
import { useMetrics } from "@/hooks/useMetrics";
import { LiveLayout } from "./LiveLayout";
import { useMachines } from "../machines/MachineProvider";
import { MonitorShell } from "@/components/MonitorShell";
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

export function LocalDashboard() {
  const router = useRouter();
  const data = useMetrics();
  const { status, error, reconnect } = data;
  const checked = useRef(false);

  useEffect(() => {
    if (checked.current) return;
    checked.current = true;
    const token = getToken();
    if (!token || isTokenExpired(token)) {
      clearToken();
      router.replace("/login");
      return;
    }
    refreshToken();
  }, [router]);

  return (
    <MonitorShell
      active="Live"
      status={status}
      updated={data.lastUpdated?.getTime()}
      error={error}
      onReconnect={reconnect}
    >
      <LocalPanels data={data} />
    </MonitorShell>
  );
}
export function LocalPanels({
  data,
  tv = false,
}: {
  data: ReturnType<typeof useMetrics>;
  tv?: boolean;
}) {
  const { local } = useMachines();
  const { metrics, services, refreshDocker, dockerRefreshing, dockerError } =
    data;
  const errors = metrics?.errors ?? {};
  const containers = services?.containers ?? [];
  const health = services?.health ?? [];
  const processes = metrics?.processes ?? [];

  return (
    <>
      {!tv && <h1 className="sr-only">{local.Name} · Live</h1>}
      {!metrics ? (
        <p role="status" className="py-12 text-center text-sm text-zinc-400">
          {data.error
            ? "Waiting for metrics. Retrying automatically…"
            : "Loading metrics…"}
        </p>
      ) : (
        <LiveLayout
          tv={tv}
          machineId="local"
          cpuInfo={errors.cpu ? undefined : metrics.cpu}
          temperature={metrics.cpu_temp}
          perCore={errors.cores ? undefined : metrics.cpu.per_core}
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
              <UptimePanel
                uptime={metrics.uptime}
                host={metrics.host && { ...metrics.host, hostname: local.Name }}
              />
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
          filesystems={metrics.disks}
          diskHealth={metrics.disk_health}
          disk={
            errors.disk || !metrics.disks?.length ? (
              <UnavailablePanel panel="disk" />
            ) : (
              <DiskPanel disks={metrics.disks ?? []} />
            )
          }
          ping={<PingPanel />}
          health={
            services ? (
              <HealthPanel health={health} />
            ) : (
              <UnavailablePanel panel="health" />
            )
          }
          containers={
            <DockerPanel
              containers={containers}
              onRefresh={refreshDocker}
              refreshing={dockerRefreshing}
              error={
                dockerError ??
                (services?.errors?.docker ? "Docker unavailable" : null)
              }
            />
          }
          processes={
            errors.processes ? (
              <UnavailablePanel panel="processes" />
            ) : (
              <ProcessesPanel processes={processes} />
            )
          }
          footer={<SystemHealthPanel metrics={metrics} services={services} />}
        />
      )}
    </>
  );
}
