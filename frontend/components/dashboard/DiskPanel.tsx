import { formatBytes } from "@/lib/format"
import type { DiskInfo } from "@/types"

export function DiskPanel({ disks }: { disks: DiskInfo[] }) {
  return (
    <div>
      <div className="text-xs text-zinc-500 mb-3">Disk</div>
      <div className="space-y-3">
        {disks.map((d) => {
          const color =
            d.used_percent > 90 ? "bg-red-500" :
            d.used_percent > 75 ? "bg-yellow-500" :
            "bg-blue-500"
          const textColor =
            d.used_percent > 90 ? "text-red-400" :
            d.used_percent > 75 ? "text-yellow-400" :
            "text-zinc-400"
          return (
            <div key={d.path}>
              <div className="flex justify-between items-baseline mb-1">
                <span className="text-sm text-zinc-300 truncate max-w-[140px]">{d.path}</span>
                <span className={`text-xs tabular-nums ${textColor}`}>{d.used_percent.toFixed(0)}%</span>
              </div>
              <div className="h-1 rounded-full bg-white/8 overflow-hidden">
                <div
                  className={`h-full rounded-full ${color} transition-all duration-700`}
                  style={{ width: `${Math.min(d.used_percent, 100)}%` }}
                />
              </div>
              <div className="flex justify-between mt-1 text-xs text-zinc-600">
                <span>{formatBytes(d.used)}</span>
                <span>{formatBytes(d.total)}</span>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
