// Fixed SVG colors in DESIGN.md are independent of Tailwind's status colors.
export const chartColors = {
  blue: "#3b82f6",
  lightBlue: "#60a5fa",
  green: "#22c55e",
  yellow: "#eab308",
  red: "#ef4444",
  cyan: "#22d3ee",
  muted: "#52525b",
  grid: "#27272a",
  track: "#ffffff10",
} as const;

export function usageRingColor(percent: number) {
  if (percent > 90) return chartColors.red;
  if (percent > 75) return chartColors.yellow;
  if (percent > 50) return chartColors.blue;
  return chartColors.green;
}

export function usageLineColor(metric: "cpu" | "memory", percent: number) {
  if (percent > 75) return chartColors.yellow;
  return metric === "cpu" ? chartColors.blue : chartColors.green;
}
