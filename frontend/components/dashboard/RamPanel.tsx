"use client"
import { PanelLabel } from "./PanelLabel";
import { usageLineColor } from "@/lib/chartColors"
import { useSampleHistory, type SampleKey } from "@/hooks/useSampleHistory"
import { Ring } from "@/components/ui/Ring"
import { Sparkline } from "@/components/ui/Sparkline"
import { formatBytes } from "@/lib/format"
import type { RAMInfo, SwapInfo } from "@/types"

export function RamPanel({ ram, swap, sampleKey = ram }: { ram: RAMInfo; swap?: SwapInfo; sampleKey?: SampleKey }) {
  const history = useSampleHistory(sampleKey, ram.used_percent)
  const pct = ram.used_percent
  const color = pct > 90 ? "text-red-400" : pct > 75 ? "text-yellow-400" : "text-white"
  const swapColor = swap && swap.used_percent > 50 ? "text-yellow-400" : "text-zinc-400"

  return (
    <div className="h-full flex flex-col justify-between">
      <div className="flex items-center gap-4 @max-[13rem]:[&>svg]:hidden compact:[&>svg]:hidden">
        <Ring value={pct} size={52} stroke={4} />
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center justify-between">
            <PanelLabel panel="memory" />
            <span className="text-xs text-zinc-400">{formatBytes(ram.total)}</span>
          </div>
          <div className={`text-2xl @max-[7rem]:text-xl font-semibold tabular-nums leading-tight ${color}`}>
            {pct.toFixed(1)}<span className="text-sm text-zinc-400 ml-0.5">%</span>
          </div>
          <div className="flex items-end justify-between gap-2 compact:block @max-[13rem]:flex-col @max-[13rem]:items-stretch">
            <span className="text-xs text-zinc-400">{formatBytes(ram.used)} used</span>
            <div className="min-w-0 flex-1 compact:[&>svg]:h-8 compact:[&>svg]:mt-1.5"><Sparkline data={history} height={16} color={usageLineColor("memory", pct)} /></div>
          </div>
        </div>
      </div>

      <div className="mt-3 compact:mt-2 compact:pt-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-t border-white/[0.06] pt-3 text-xs">
        <span className="text-zinc-400">{ram.speed?.rated ? "RAM speed (rated)" : "RAM speed"}</span>
        <span className="tabular-nums text-zinc-200">
          {ram.speed?.rates_mts?.length ? ram.speed.rates_mts.join(" / ") + " MT/s" : "—"}
        </span>
      </div>

      {swap && swap.total > 0 && (
        <div className="mt-3 pt-3 compact:mt-2 compact:pt-2 border-t border-white/[0.06]">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs text-zinc-400">Swap</span>
            <span className={`text-xs tabular-nums ${swapColor}`}>
              {formatBytes(swap.used)} / {formatBytes(swap.total)}
            </span>
          </div>
          <div className="h-1 rounded-full bg-white/8 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${swap.used_percent > 50 ? "bg-yellow-500" : "bg-violet-500"}`}
              style={{ width: `${Math.min(swap.used_percent, 100)}%` }}
            />
          </div>
        </div>
      )}
    </div>
  )
}
