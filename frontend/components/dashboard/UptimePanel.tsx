import type { UptimeInfo, HostInfo } from "@/types"

export function UptimePanel({ uptime, host }: { uptime: UptimeInfo; host?: HostInfo }) {
  return (
    <div className="h-full flex flex-col justify-between">
      {/* Uptime */}
      <div>
        <div className="text-xs text-zinc-400 mb-1">Uptime</div>
        <div className="flex flex-wrap items-baseline gap-1 tabular-nums">
          {uptime.days > 0 && (
            <><span className="text-2xl font-semibold text-white">{uptime.days}</span><span className="text-sm text-zinc-400 mr-1">d</span></>
          )}
          <span className="text-2xl font-semibold text-white">{String(uptime.hours).padStart(2, "0")}</span>
          <span className="text-sm text-zinc-400">h</span>
          <span className="text-2xl font-semibold text-white">{String(uptime.minutes).padStart(2, "0")}</span>
          <span className="text-sm text-zinc-400">m</span>
        </div>
      </div>

      {/* Host details */}
      {host && (
        <div className="mt-3 space-y-1.5 border-t border-white/[0.06] pt-3">
          <Row label="Host" value={host.hostname} />
          <Row label="OS" value={[host.platform || host.os, host.platform_version].filter(Boolean).join(" ")} />
          <Row label="Kernel" value={host.kernel_version} />
          <Row label="CPU" value={host.cpu_model} truncate />
          {host.local_ips?.length > 0 && (
            <Row label="IP" value={host.local_ips.join(", ")} />
          )}
        </div>
      )}
    </div>
  )
}

function Row({ label, value, truncate }: { label: string; value: string; truncate?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <span className="text-xs text-zinc-400 shrink-0">{label}</span>
      <span dir="auto" title={value} className={`text-xs text-zinc-400 text-right min-w-0 wrap-anywhere ${truncate ? "truncate" : ""}`}>{value || "—"}</span>
    </div>
  )
}
