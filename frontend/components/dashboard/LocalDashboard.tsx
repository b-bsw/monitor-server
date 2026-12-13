"use client";
import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { getToken, isTokenExpired, clearToken, refreshToken } from "@/lib/auth";
import { useMetrics } from "@/hooks/useMetrics";
import { Header } from "@/components/Header";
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

export function Card({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-xl bg-black  border-2 border-white/8 p-4 ${className} hover:bg-zinc-950/35  transition-all duration-300`}
    >
      {children}
    </div>
  );
}

export function LocalDashboard({ toolbar }: { toolbar: React.ReactNode }) {
  const router = useRouter();
  const {
    metrics,
    services,
    error,
    connected,
    reconnect,
    refreshDocker,
    dockerRefreshing,
    dockerError,
  } = useMetrics();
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

  const containers = services?.containers ?? [];
  const health = services?.health ?? [];
  const processes = metrics?.processes ?? [];

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-black text-zinc-100">
      <Header
        page="dashboard"
        connected={connected}
        error={error}
        onReconnect={reconnect}
      />

      {toolbar}
      {!metrics ? (
        <div className="min-h-0 flex-1 flex items-center justify-center text-zinc-700 text-sm">
          Loading…
        </div>
      ) : (
        /* The scroll area starts below the header at every viewport size. */
        <div className="min-h-0 flex-1 overflow-y-auto scrollbar-hide">
          <div
            className="max-w-5xl mx-auto px-4 py-4 gap-3
              flex flex-col
              sm:grid sm:min-h-full"
            style={{ gridTemplateRows: "1fr 1fr 1.4fr 1fr auto" }}
          >
            {/* Row 1 — vitals */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Card>
                <CpuPanel
                  cpu={metrics.cpu}
                  load={metrics.load}
                  temp={metrics.cpu_temp}
                />
              </Card>
              <Card>
                <RamPanel ram={metrics.ram} swap={metrics.swap} />
              </Card>
              <Card>
                <UptimePanel uptime={metrics.uptime} host={metrics.host} />
              </Card>
            </div>

            {/* Row 2 — network + disk */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Card>
                <NetPanel network={metrics.network ?? []} />
              </Card>
              <Card>
                <DiskPanel disks={metrics.disks ?? []} />
              </Card>
            </div>

            {/* Row 3 — ping + health */}
            <div
              className={`grid grid-cols-1 gap-3 ${health.length > 0 ? "sm:grid-cols-2" : "sm:grid-cols-1"}`}
            >
              <Card className="flex flex-col justify-center">
                <PingPanel />
              </Card>
              {health.length > 0 && (
                <Card>
                  <HealthPanel health={health} />
                </Card>
              )}
            </div>

            {/* Row 4 — docker + processes */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Card>
                <DockerPanel
                  containers={containers}
                  onRefresh={refreshDocker}
                  refreshing={dockerRefreshing}
                  error={dockerError}
                />
              </Card>
              <Card className="sm:col-span-2">
                <ProcessesPanel processes={processes} />
              </Card>
            </div>

            {/* Row 5 — overall system health */}
            <Card>
              <SystemHealthPanel metrics={metrics} services={services} />
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
