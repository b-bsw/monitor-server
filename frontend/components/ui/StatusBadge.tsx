interface StatusBadgeProps {
  running: boolean
  label?: string
}

export function StatusBadge({ running, label }: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${
        running
          ? "bg-green-500/10 text-green-400 ring-1 ring-green-500/20"
          : "bg-red-500/10 text-red-400 ring-1 ring-red-500/20"
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${running ? "bg-green-400 animate-pulse" : "bg-red-400"}`}
      />
      {label ?? (running ? "Running" : "Stopped")}
    </span>
  )
}
