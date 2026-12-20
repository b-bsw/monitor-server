"use client";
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
  const { connected, error, reconnect } = data;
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
      connected={connected}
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
  const containers = services?.containers ?? [];
  const health = services?.health ?? [];
  const processes = metrics?.processes ?? [];

  return (
    <>
      {" "}
      {!metrics ? (
        <p className="py-12 text-center text-sm text-zinc-400">Loading…</p>
      ) : (
        <LiveLayout
          tv={tv}
          machineId="local"
          cpuInfo={metrics.cpu}
          temperature={metrics.cpu_temp}
          perCore={metrics.cpu.per_core}
          cpu={
            <CpuPanel
              cpu={metrics.cpu}
              load={metrics.load}
              temp={metrics.cpu_temp}
            />
          }
          memory={<RamPanel ram={metrics.ram} swap={metrics.swap} />}
          uptime={
            <UptimePanel
              uptime={metrics.uptime}
              host={metrics.host && { ...metrics.host, hostname: local.Name }}
            />
          }
          interfaces={metrics.network}
          network={<NetPanel network={metrics.network ?? []} />}
          filesystems={metrics.disks}
          diskHealth={metrics.disk_health}
          disk={<DiskPanel disks={metrics.disks ?? []} />}
          ping={<PingPanel />}
          health={<HealthPanel health={health} />}
          containers={
            <DockerPanel
              containers={containers}
              onRefresh={refreshDocker}
              refreshing={dockerRefreshing}
              error={dockerError}
            />
          }
          processes={<ProcessesPanel processes={processes} />}
          footer={<SystemHealthPanel metrics={metrics} services={services} />}
        />
      )}
    </>
  );
}
