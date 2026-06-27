interface StatCardProps {
  title: string
  value: string
  sub?: string
  percent?: number
  icon?: React.ReactNode
}

export function StatCard({ title, value, sub, percent, icon }: StatCardProps) {
  const barColor =
    percent === undefined
      ? "bg-blue-500"
      : percent > 90
        ? "bg-red-500"
        : percent > 70
          ? "bg-yellow-500"
          : "bg-green-500"

  return (
    <div className="rounded-xl border border-white/10 bg-white/5 p-4 backdrop-blur-sm">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-medium text-zinc-400 uppercase tracking-wider">{title}</span>
        {icon && <span className="text-zinc-500">{icon}</span>}
      </div>
      <div className="text-2xl font-bold text-white">{value}</div>
      {sub && <div className="text-xs text-zinc-500 mt-1">{sub}</div>}
      {percent !== undefined && (
        <div className="mt-3">
          <div className="flex justify-between text-xs text-zinc-500 mb-1">
            <span>Usage</span>
            <span>{percent.toFixed(1)}%</span>
          </div>
          <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${barColor}`}
              style={{ width: `${Math.min(percent, 100)}%` }}
            />
          </div>
        </div>
      )}
    </div>
  )
}
