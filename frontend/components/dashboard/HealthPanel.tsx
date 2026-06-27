import type { HealthResult } from "@/types"

export function HealthPanel({ health }: { health: HealthResult[] }) {
  if (health.length === 0) return null
  const healthy = health.filter((h) => h.healthy).length

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs text-zinc-500">Health</span>
        <span className="text-xs text-zinc-600">{healthy}/{health.length}</span>
      </div>
      <div className="space-y-2">
        {health.map((h) => (
          <div key={h.url} className="flex items-center gap-2">
            <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${h.healthy ? "bg-green-400" : "bg-red-500"}`} />
            <span className="text-sm text-zinc-300 truncate flex-1">{h.name}</span>
            <span className="text-xs text-zinc-600 tabular-nums shrink-0">
              {h.status_code > 0 ? h.status_code : "—"}
            </span>
            <span className={`text-xs tabular-nums shrink-0 ${
              h.latency_ms > 0 ? (h.latency_ms < 200 ? "text-zinc-500" : "text-yellow-500") : "text-zinc-700"
            }`}>
              {h.latency_ms > 0 ? `${h.latency_ms}ms` : "—"}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}
