"use client"

import { chartColors, usageRingColor } from "@/lib/chartColors"

interface RingProps {
  value: number  // 0–100
  size?: number
  stroke?: number
}

export function Ring({ value, size = 56, stroke = 5 }: RingProps) {
  const r = (size - stroke) / 2
  const circ = 2 * Math.PI * r
  const fill = circ * (1 - Math.min(value, 100) / 100)
  const color = usageRingColor(value)

  return (
    <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={chartColors.track} strokeWidth={stroke} />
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
