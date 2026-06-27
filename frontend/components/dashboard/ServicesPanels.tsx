"use client"
import { StatusBadge } from "@/components/ui/StatusBadge"
import type { ServicesResponse } from "@/types"

export function ServicesPanels({ services }: { services: ServicesResponse }) {
  const { containers, systemd, health } = services

  return (
    <div className="space-y-4">
      {/* Docker */}
      <div className="rounded-xl border border-white/10 bg-white/5 p-4 backdrop-blur-sm">
        <div className="flex items-center justify-between mb-3">
          <div className="text-xs font-medium text-zinc-400 uppercase tracking-wider">Docker Containers</div>
          <span className="text-xs text-zinc-600">{containers.length} total</span>
        </div>
        {containers.length === 0 ? (
          <div className="text-sm text-zinc-600 italic">No containers found</div>
        ) : (
          <div className="space-y-2">
            {containers.map((c) => (
              <div key={c.id} className="flex items-center justify-between py-1">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-zinc-200 truncate">{c.name}</div>
                  <div className="text-xs text-zinc-600 truncate">{c.image}</div>
                </div>
                <div className="flex items-center gap-3 ml-4 shrink-0">
                  <span className="text-xs text-zinc-600 font-mono">{c.id}</span>
                  <StatusBadge running={c.running} label={c.running ? "Running" : "Stopped"} />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* systemd */}
      <div className="rounded-xl border border-white/10 bg-white/5 p-4 backdrop-blur-sm">
        <div className="flex items-center justify-between mb-3">
          <div className="text-xs font-medium text-zinc-400 uppercase tracking-wider">Systemd Units</div>
          <span className="text-xs text-zinc-600">
            {systemd.filter((u) => u.running).length}/{systemd.length} active
          </span>
        </div>
        {systemd.length === 0 ? (
          <div className="text-sm text-zinc-600 italic">No units found</div>
        ) : (
          <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
            {systemd.map((u) => (
              <div key={u.name} className="flex items-center justify-between py-0.5">
                <span className="text-sm text-zinc-300 font-mono truncate mr-4">{u.name}</span>
                <StatusBadge running={u.running} label={u.sub_state} />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Health endpoints */}
      {health.length > 0 && (
        <div className="rounded-xl border border-white/10 bg-white/5 p-4 backdrop-blur-sm">
          <div className="text-xs font-medium text-zinc-400 uppercase tracking-wider mb-3">Health Endpoints</div>
          <div className="space-y-2">
            {health.map((h) => (
              <div key={h.url} className="flex items-center justify-between py-1">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-zinc-200">{h.name}</div>
                  <div className="text-xs text-zinc-600 truncate">{h.url}</div>
                </div>
                <div className="flex items-center gap-3 ml-4 shrink-0">
                  {h.status_code > 0 && (
                    <span className="text-xs text-zinc-600">{h.status_code}</span>
                  )}
                  {h.latency_ms > 0 && (
                    <span className="text-xs text-zinc-600">{h.latency_ms}ms</span>
                  )}
                  <StatusBadge running={h.healthy} label={h.healthy ? "Healthy" : "Down"} />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
