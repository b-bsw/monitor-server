import { PanelLabel } from "./PanelLabel";
import { Button } from "@/components/ui/button";
import { RefreshCw } from "lucide-react"
import type { ContainerInfo } from "@/types"

export function DockerPanel({ containers, onRefresh, refreshing, error }: {
  containers: ContainerInfo[]
  onRefresh?: () => Promise<void>
  refreshing: boolean
  error: string | null
}) {
  const running = containers.filter((c) => c.running).length
  const failed = containers.filter((c) => !c.running && c.status.toLowerCase().includes("exit"))

  // sort: failed first, then running
  const sorted = [
    ...failed,
    ...containers.filter((c) => !c.running && !c.status.toLowerCase().includes("exit")),
    ...containers.filter((c) => c.running),
  ]

  return (
    <div className="h-full flex flex-col" aria-busy={refreshing}>
      <div className="flex flex-wrap items-center justify-between mb-3">
        <PanelLabel panel="containers">Docker</PanelLabel>
        <div className="flex flex-wrap items-center gap-2">
          {failed.length > 0 && (
            <span className="text-xs text-red-400 font-medium">{failed.length} failed</span>
          )}
          <span className="text-xs text-zinc-400 tabular-nums">{running}/{containers.length}</span>
          {onRefresh && <span className="relative group/tip">
            <Button variant="ghost" size="icon-sm"
              type="button"
              aria-label="Refresh Docker containers"
              disabled={refreshing}
              onClick={() => void onRefresh()}
              className="text-muted-foreground pointer-coarse:size-11"
            >
              <RefreshCw aria-hidden="true" className={`h-3.5 w-3.5 ${refreshing ? "animate-spin motion-reduce:animate-none" : ""}`} />
            </Button>
            <span role="tooltip" className="pointer-events-none absolute right-0 bottom-full mb-1 z-10 whitespace-nowrap rounded-md border bg-popover px-2 py-1 shadow-md text-xs text-zinc-200 opacity-0 group-hover/tip:opacity-100 group-focus-within/tip:opacity-100 transition-opacity">
              {refreshing ? "Refreshing Docker…" : "Refresh Docker"}
            </span>
          </span>}
        </div>
      </div>

      {error && <p role="alert" className="mb-2 text-xs text-red-400 break-words">{error}</p>}

      {containers.length === 0 ? (
        <div className="text-xs text-zinc-400 py-2">No containers</div>
      ) : (
        <div className="flex-1 space-y-2 overflow-hidden">
          {sorted.map((c) => {
            const isFailed = !c.running && c.status.toLowerCase().includes("exit")
            return (
              <div key={c.id}>
                <div className="flex items-center gap-2">
                  <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                    c.running ? "bg-emerald-400" : isFailed ? "bg-red-500" : "bg-zinc-600"
                  }`} />
                  <span title={c.name} dir="auto" className="text-sm text-zinc-300 truncate flex-1">{c.name}</span>
                  <span className={`text-xs shrink-0 ${
                    c.running ? "text-emerald-400" : isFailed ? "text-red-400" : "text-zinc-400"
                  }`}>
                    {isFailed ? "failed" : c.running ? "up" : "down"}
                  </span>
                </div>
                {c.ports?.length > 0 && (
                  <div className="ml-3.5 mt-0.5 flex flex-wrap gap-1">
                    {c.ports.map((p, i) => (
                      <span
                        key={`${p.host_port}-${p.internal}-${i}`}
                        className="text-xs text-zinc-400 tabular-nums bg-white/4 rounded px-1.5 py-0.5"
                      >
                        {p.host_ip && p.host_ip + ":"}{p.host_port}→{p.internal}/{p.proto}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
