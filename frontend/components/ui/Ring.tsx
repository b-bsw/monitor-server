"use client"

interface RingProps {
  value: number  // 0–100
  size?: number
  stroke?: number
}

export function Ring({ value, size = 56, stroke = 5 }: RingProps) {
  const r = (size - stroke) / 2
  const circ = 2 * Math.PI * r
  const fill = circ * (1 - Math.min(value, 100) / 100)
  const color =
    value > 90 ? "#ef4444" :
    value > 75 ? "#eab308" :
    value > 50 ? "#3b82f6" :
    "#22c55e"

  return (
    <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#ffffff10" strokeWidth={stroke} />
      <circle
        cx={size / 2} cy={size / 2} r={r}
        fill="none" stroke={color} strokeWidth={stroke}
        strokeDasharray={circ}
        strokeDashoffset={fill}
        strokeLinecap="round"
        className="motion-safe:[transition:stroke-dashoffset_0.6s_ease,stroke_0.3s]"
      />
    </svg>
  )
}
