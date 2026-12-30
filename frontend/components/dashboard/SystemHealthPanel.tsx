import { PanelLabel } from "./PanelLabel";
export function SystemHealthPanel({ score }: { score: number | null }) {
  if (score === null)
    return <PanelLabel panel="footer">System Health · unavailable</PanelLabel>;
  const filledSegments = Math.round(score / 10);

  const color =
    score < 50 ? "bg-red-500" : score < 75 ? "bg-yellow-500" : "bg-emerald-500";
  const textColor =
    score < 50
      ? "text-red-400"
      : score < 75
        ? "text-yellow-400"
        : "text-emerald-400";

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between mb-2">
        <PanelLabel panel="footer">System Health</PanelLabel>
        <span
          className={`text-xs font-semibold tabular-nums whitespace-nowrap ${textColor}`}
        >
          {score.toFixed(0)}%
        </span>
      </div>
      <div className="flex items-center gap-1.5">
        {Array.from({ length: 10 }).map((_, i) => (
          <div
            key={i}
            className={`h-2.5 flex-1 rounded-sm transition-colors duration-700 ${
              i < filledSegments ? color : "bg-white/8"
            }`}
          />
        ))}
      </div>
    </div>
  );
}
