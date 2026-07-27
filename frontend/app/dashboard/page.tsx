"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { getToken, isTokenExpired, clearToken, refreshToken } from "@/lib/auth";
import { useMetrics } from "@/hooks/useMetrics";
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

function Card({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-xl bg-zinc-900/60 border border-white/6 p-4 ${className}`}
    >
      {children}
    </div>
  );
}

export default function DashboardPage() {
  const router = useRouter();
  const { metrics, services, error, lastUpdated, connected, reconnect } =
    useMetrics();
  const checked = useRef(false);

  // Live clock that ticks every second
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1_000);
    return () => clearInterval(timer);
  }, []);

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
  }, []);

  const containers = services?.containers ?? [];
  const health = services?.health ?? [];
  const processes = metrics?.processes ?? [];

  return (
    <div className="h-screen relative bg-zinc-950 text-zinc-100 overflow-hidden">
      {/* Header — floats over content so it stays translucent */}
      <header className="absolute top-0 inset-x-0 z-10 border-b border-white/6 px-6 h-12 flex items-center justify-between backdrop-blur-xs">
        <div className="flex items-center gap-3">
          <span className="text-sm font-medium text-white">Monitor</span>
          <span
            className={`w-2 h-2 rounded-full ${connected ? "bg-emerald-500" : "bg-yellow-500 animate-pulse"}`}
            title={connected ? "live" : "reconnecting…"}
          />
          {error && (
            <span className="flex items-center gap-2">
              <span className="text-xs text-red-400">{error}</span>
              <button
                onClick={reconnect}
                className="text-xs text-red-400 hover:text-red-300 underline underline-offset-2 transition-colors cursor-pointer"
              >
                retry
              </button>
            </span>
          )}
        </div>
        <div className="flex items-center gap-4">
          <span className="text-xs text-zinc-400 tabular-nums">
            {now.toLocaleTimeString("en-GB")}
          </span>
          <button
            onClick={() => router.push("/settings")}
            className="text-xs text-zinc-600 hover:text-zinc-400 transition-colors cursor-pointer"
          >
            settings
          </button>
          <button
            onClick={() => {
              clearToken();
              router.replace("/login");
            }}
            className="text-xs text-zinc-600 hover:text-zinc-400 transition-colors cursor-pointer"
          >
            logout
          </button>
        </div>
      </header>

      {!metrics ? (
        <div className="h-full flex items-center justify-center text-zinc-700 text-sm">
          Loading…
        </div>
      ) : (
        /* Desktop: fixed 4-row grid filling viewport. Mobile: scrollable stack */
        <div className="h-full overflow-y-auto pt-12">
          <div
            className="max-w-5xl mx-auto px-4 py-4 gap-3
              flex flex-col
              sm:grid sm:h-[calc(100%-3rem)]"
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
                <DockerPanel containers={containers} />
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
