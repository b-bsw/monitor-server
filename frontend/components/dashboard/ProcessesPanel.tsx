"use client"
import { formatBytes } from "@/lib/format"
import type { ProcessInfo } from "@/types"

export function ProcessesPanel({ processes }: { processes: ProcessInfo[] }) {
  const maxCpu = Math.max(...processes.map((p) => p.cpu_percent), 1)

  return (
    <div className="h-full flex flex-col">
      <div className="text-xs text-zinc-500 mb-3">Top Processes</div>
      <div className="flex-1 space-y-2 overflow-hidden">
        {processes.map((p) => (
          <div key={p.pid} className="flex items-center gap-2">
            <div className="w-28 sm:w-32 truncate text-xs text-zinc-300 shrink-0">{p.name}</div>
            <div className="flex-1 relative h-1 rounded-full bg-white/8 overflow-hidden">
              <div
                className="absolute inset-y-0 left-0 rounded-full bg-blue-500 transition-all duration-500"
                style={{ width: `${(p.cpu_percent / maxCpu) * 100}%` }}
              />
            </div>
            <span className="text-xs tabular-nums text-zinc-400 w-10 text-right shrink-0">
              {p.cpu_percent.toFixed(1)}%
            </span>
            <span className="text-xs tabular-nums text-zinc-600 w-14 text-right shrink-0 hidden sm:block">
              {formatBytes(p.mem_rss)}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}
