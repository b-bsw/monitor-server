import type { ContainerInfo } from "@/types"

export function DockerPanel({ containers }: { containers: ContainerInfo[] }) {
  const running = containers.filter((c) => c.running).length

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs text-zinc-500">Docker</span>
        <span className="text-xs text-zinc-600">{running}/{containers.length}</span>
      </div>
      {containers.length === 0 ? (
        <div className="text-xs text-zinc-700 py-2">No containers</div>
      ) : (
        <div className="space-y-1.5">
          {containers.map((c) => (
            <div key={c.id} className="flex items-center gap-2">
              <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${c.running ? "bg-green-400" : "bg-zinc-600"}`} />
              <span className="text-sm text-zinc-300 truncate flex-1">{c.name}</span>
              <span className={`text-xs shrink-0 ${c.running ? "text-green-600" : "text-zinc-600"}`}>
                {c.running ? "up" : "down"}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
