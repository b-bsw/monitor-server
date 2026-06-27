"use client"
import { useEffect, useState } from "react"
import { Ring } from "@/components/ui/Ring"
import { Sparkline } from "@/components/ui/Sparkline"
import { formatBytes } from "@/lib/format"
import type { RAMInfo } from "@/types"

export function RamPanel({ ram }: { ram: RAMInfo }) {
  const [history, setHistory] = useState<number[]>([])
  useEffect(() => { setHistory((h) => [...h.slice(-59), ram.used_percent]) }, [ram.used_percent])
  const pct = ram.used_percent
  const color = pct > 90 ? "text-red-400" : pct > 75 ? "text-yellow-400" : "text-white"

  return (
    <div className="flex items-center gap-4">
      <Ring value={pct} size={52} stroke={4} />
      <div className="flex-1 min-w-0">
        <div className="flex items-baseline justify-between">
          <span className="text-xs text-zinc-500">Memory</span>
          <span className="text-xs text-zinc-600">{formatBytes(ram.total)}</span>
        </div>
        <div className={`text-2xl font-semibold tabular-nums leading-tight ${color}`}>
          {pct.toFixed(1)}<span className="text-sm text-zinc-500 ml-0.5">%</span>
        </div>
        <div className="flex items-end justify-between">
          <span className="text-xs text-zinc-600">{formatBytes(ram.used)} used</span>
          <Sparkline data={history} width={60} height={16} color={pct > 75 ? "#eab308" : "#22c55e"} />
        </div>
      </div>
    </div>
  )
}
