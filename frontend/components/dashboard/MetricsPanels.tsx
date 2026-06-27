"use client"
import { StatCard } from "@/components/ui/StatCard"
import { formatBytes, formatBps, formatUptime } from "@/lib/format"
import type { MetricsResponse } from "@/types"

export function MetricsPanels({ metrics }: { metrics: MetricsResponse }) {
  const { cpu, ram, disks, network, uptime } = metrics

  const totalNet = network.reduce(
    (acc, n) => ({ send: acc.send + n.send_rate_bps, recv: acc.recv + n.recv_rate_bps }),
    { send: 0, recv: 0 }
  )

  return (
    <div className="space-y-4">
      {/* Row 1: CPU / RAM / Uptime */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          title="CPU"
          value={`${cpu.usage_percent.toFixed(1)}%`}
          sub={`${cpu.cores} cores`}
          percent={cpu.usage_percent}
        />
        <StatCard
          title="RAM"
          value={formatBytes(ram.used)}
          sub={`of ${formatBytes(ram.total)}`}
          percent={ram.used_percent}
        />
        <StatCard
          title="Uptime"
          value={formatUptime(uptime.days, uptime.hours, uptime.minutes)}
          sub="since last boot"
        />
      </div>

      {/* Row 2: Network */}
      <div className="rounded-xl border border-white/10 bg-white/5 p-4 backdrop-blur-sm">
        <div className="text-xs font-medium text-zinc-400 uppercase tracking-wider mb-3">Network</div>
        <div className="space-y-2">
          {network.map((n) => (
            <div key={n.interface} className="flex items-center justify-between text-sm">
              <span className="text-zinc-300 font-mono">{n.interface}</span>
              <div className="flex gap-4 text-xs text-zinc-500">
                <span className="text-green-400">↑ {formatBps(n.send_rate_bps)}</span>
                <span className="text-blue-400">↓ {formatBps(n.recv_rate_bps)}</span>
                <span>Sent: {formatBytes(n.bytes_sent)}</span>
                <span>Recv: {formatBytes(n.bytes_recv)}</span>
              </div>
            </div>
          ))}
          {network.length > 1 && (
            <div className="border-t border-white/5 pt-2 flex justify-end gap-4 text-xs">
              <span className="text-zinc-500">Total</span>
              <span className="text-green-400">↑ {formatBps(totalNet.send)}</span>
              <span className="text-blue-400">↓ {formatBps(totalNet.recv)}</span>
            </div>
          )}
        </div>
      </div>

      {/* Row 3: Disks */}
      <div className="rounded-xl border border-white/10 bg-white/5 p-4 backdrop-blur-sm">
        <div className="text-xs font-medium text-zinc-400 uppercase tracking-wider mb-3">Disks</div>
        <div className="space-y-3">
          {disks.map((d) => (
            <div key={d.path}>
              <div className="flex justify-between text-sm mb-1">
                <span className="text-zinc-300 font-mono">{d.path}</span>
                <span className="text-zinc-500 text-xs">
                  {formatBytes(d.used)} / {formatBytes(d.total)} ({d.used_percent.toFixed(1)}%)
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    d.used_percent > 90
                      ? "bg-red-500"
                      : d.used_percent > 70
                        ? "bg-yellow-500"
                        : "bg-blue-500"
                  }`}
                  style={{ width: `${Math.min(d.used_percent, 100)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
