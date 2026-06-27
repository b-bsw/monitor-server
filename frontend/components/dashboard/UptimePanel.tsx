import type { UptimeInfo } from "@/types"

export function UptimePanel({ uptime }: { uptime: UptimeInfo }) {
  return (
    <div>
      <div className="text-xs text-zinc-500 mb-1">Uptime</div>
      <div className="flex items-baseline gap-1 tabular-nums">
        {uptime.days > 0 && (
          <><span className="text-2xl font-semibold text-white">{uptime.days}</span><span className="text-sm text-zinc-500 mr-1">d</span></>
        )}
        <span className="text-2xl font-semibold text-white">{String(uptime.hours).padStart(2, "0")}</span>
        <span className="text-sm text-zinc-500">h</span>
        <span className="text-2xl font-semibold text-white">{String(uptime.minutes).padStart(2, "0")}</span>
        <span className="text-sm text-zinc-500">m</span>
      </div>
    </div>
  )
}
