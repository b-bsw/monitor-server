"use client"
import { useEffect, useRef, useState } from "react"
import { Ring } from "@/components/ui/Ring"
import { Sparkline } from "@/components/ui/Sparkline"
import type { CPUInfo } from "@/types"

export function CpuPanel({ cpu }: { cpu: CPUInfo }) {
  const [history, setHistory] = useState<number[]>([])
  useEffect(() => { setHistory((h) => [...h.slice(-59), cpu.usage_percent]) }, [cpu.usage_percent])
  const pct = cpu.usage_percent
  const color = pct > 90 ? "text-red-400" : pct > 75 ? "text-yellow-400" : "text-white"

  return (
    <div className="flex items-center gap-4">
      <Ring value={pct} size={52} stroke={4} />
      <div className="flex-1 min-w-0">
        <div className="flex items-baseline justify-between">
          <span className="text-xs text-zinc-500">CPU</span>
          <span className="text-xs text-zinc-600">{cpu.cores} cores</span>
        </div>
        <div className={`text-2xl font-semibold tabular-nums leading-tight ${color}`}>
          {pct.toFixed(1)}<span className="text-sm text-zinc-500 ml-0.5">%</span>
        </div>
        <Sparkline data={history} width={100} height={16} color={pct > 75 ? "#eab308" : "#3b82f6"} />
      </div>
    </div>
  )
}
