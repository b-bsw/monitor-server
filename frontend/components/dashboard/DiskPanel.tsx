import { PanelLabel } from "./PanelLabel";
import { Progress } from "@/components/ui/progress";
import { formatBytes } from "@/lib/format";
import type { DiskInfo } from "@/types";

export function DiskPanel({ disks }: { disks: DiskInfo[] }) {
  return (
    <div>
      <PanelLabel panel="disk" className="mb-3" />
      <div className="space-y-3">
        {disks.map((d) => {
          const color =
            d.used_percent > 90
              ? "bg-red-500"
              : d.used_percent > 75
                ? "bg-yellow-500"
                : "bg-blue-500";
          const textColor =
            d.used_percent > 90
              ? "text-red-400"
              : d.used_percent > 75
                ? "text-yellow-400"
                : "text-zinc-400";
          return (
            <div key={d.path}>
              <div className="flex justify-between items-baseline mb-1">
                <span className="text-sm text-zinc-300 min-w-0 truncate pr-3">
                  {d.path}
                </span>
                <span className={`shrink-0 text-xs tabular-nums ${textColor}`}>
                  {d.used_percent.toFixed(0)}%
                </span>
              </div>
              <Progress
                aria-label={d.path}
                value={Math.max(0, Math.min(d.used_percent, 100))}
                className="h-1 bg-muted"
                indicatorClassName={color}
              />
              <div className="flex justify-between mt-1 text-xs text-zinc-400">
                <span>{formatBytes(d.used)}</span>
                <span>{formatBytes(d.total)}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
