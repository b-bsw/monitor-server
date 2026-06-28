"use client";
import { useEffect, useRef } from "react";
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
import { SystemdPanel } from "@/components/dashboard/SystemdPanel";
import { HealthPanel } from "@/components/dashboard/HealthPanel";

function Card({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-xl bg-zinc-900/60 border border-white/[0.06] p-4 ${className}`}
    >
      {children}
    </div>
  );
}

export default function DashboardPage() {
  const router = useRouter();
  const { metrics, services, error, lastUpdated, connected } = useMetrics();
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
  }, []);

  const containers = services?.containers ?? [];
  const systemd = services?.systemd ?? [];
  const health = services?.health ?? [];

  return (
    <div className="h-screen flex flex-col bg-zinc-950 text-zinc-100 overflow-hidden">
      {/* Header */}
      <header className="shrink-0 border-b border-white/6 px-6 h-12 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="text-sm font-medium text-white">Monitor</span>
          <span
            className={`w-2 h-2 rounded-full ${connected ? "bg-emerald-500" : "bg-yellow-500 animate-pulse"}`}
            title={connected ? "live" : "reconnecting…"}
          />
          {error && <span className="text-xs text-red-400">{error}</span>}
        </div>
        <div className="flex items-center gap-4">
          {lastUpdated && (
            <span className="text-xs text-zinc-600">
              {lastUpdated.toLocaleTimeString("en-GB")}
            </span>
          )}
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
        <div className="flex-1 flex items-center justify-center text-zinc-700 text-sm">
          Loading…
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto">
          <div
            className="h-full max-w-5xl mx-auto px-4 py-4 grid gap-3"
            style={{
              gridTemplateRows: "1fr 1fr 1fr 1fr",
            }}
          >
            {/* Row 1 — vitals */}
            <div className="grid grid-cols-3 gap-3">
              <Card>
                <CpuPanel cpu={metrics.cpu} />
              </Card>
              <Card>
                <RamPanel ram={metrics.ram} />
              </Card>
              <Card>
                <UptimePanel uptime={metrics.uptime} />
              </Card>
            </div>

            {/* Row 2 — network + disk */}
            <div className="grid grid-cols-2 gap-3">
              <Card>
                <NetPanel network={metrics.network ?? []} />
              </Card>
              <Card>
                <DiskPanel disks={metrics.disks ?? []} />
              </Card>
            </div>

            {/* Row 3 — ping + health */}
            <div
              className={`grid gap-3 ${health.length > 0 ? "grid-cols-2" : "grid-cols-1"}`}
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

            {/* Row 4 — docker + systemd */}
            <div className="grid grid-cols-3 gap-3">
              <Card>
                <DockerPanel containers={containers} />
              </Card>
              <Card className="col-span-2">
                <SystemdPanel units={systemd} />
              </Card>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
