import type { MetricsResponse, ServicesResponse } from "@/types"

function computeHealthScore(metrics: MetricsResponse, services: ServicesResponse | null): number {
  const scores: number[] = []

  scores.push(100 - metrics.cpu.usage_percent)
  scores.push(100 - metrics.ram.used_percent)

  if (metrics.disks?.length) {
    const worst = Math.max(...metrics.disks.map((d) => d.used_percent))
    scores.push(100 - worst)
  }

  const containers = services?.containers ?? []
  if (containers.length) {
    const running = containers.filter((c) => c.running).length
    scores.push((running / containers.length) * 100)
  }

  const health = services?.health ?? []
  if (health.length) {
    const healthy = health.filter((h) => h.healthy).length
    scores.push((healthy / health.length) * 100)
  }

  const avg = scores.reduce((s, v) => s + v, 0) / scores.length
  return Math.max(0, Math.min(100, avg))
}

export function SystemHealthPanel({
  metrics,
  services,
}: {
  metrics: MetricsResponse
  services: ServicesResponse | null
}) {
  const score = computeHealthScore(metrics, services)
  const filledSegments = Math.round(score / 10)

  const color =
    score < 50 ? "bg-red-500" :
    score < 75 ? "bg-yellow-500" :
    "bg-emerald-500"
  const textColor =
    score < 50 ? "text-red-400" :
    score < 75 ? "text-yellow-400" :
    "text-emerald-400"

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs text-zinc-400">System Health</span>
        <span className={`text-xs font-semibold tabular-nums ${textColor}`}>{score.toFixed(0)}%</span>
      </div>
      <div className="flex items-center gap-1.5">
        {Array.from({ length: 10 }).map((_, i) => (
          <div
            key={i}
            className={`h-2.5 flex-1 rounded-sm transition-colors duration-700 ${
              i < filledSegments ? color : "bg-white/8"
            }`}
          />
        ))}
      </div>
    </div>
  )
}
