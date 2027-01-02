import { PanelLabel } from "./PanelLabel";
import { Progress } from "@/components/ui/progress";
import { formatBytes } from "@/lib/format";
import type { DiskInfo } from "@/types";

export function DiskPanel({ disks }: { disks: DiskInfo[] }) {
  return (
    <div>
      <PanelLabel panel="disk" className="mb-3" />
      <div className="space-y-3">
        {disks.map((d) => (
          <DiskUsage
            key={d.path}
            name={d.path}
            percent={d.used_percent}
            used={formatBytes(d.used)}
            total={formatBytes(d.total)}
          />
        ))}
      </div>
    </div>
  );
}
export function DiskUsage({
  name,
  percent,
  used,
  total,
}: {
  name: string;
  percent?: number;
  used: string;
  total: string;
}) {
  const color =
    percent != null && percent > 90
      ? "bg-red-500"
      : percent != null && percent > 75
        ? "bg-yellow-500"
        : "bg-blue-500";
  const textColor =
    percent != null && percent > 90
      ? "text-red-400"
      : percent != null && percent > 75
        ? "text-yellow-400"
        : "text-zinc-400";
  return (
    <div>
      <div className="flex justify-between items-baseline mb-1">
        <span className="text-sm text-zinc-300 min-w-0 truncate pr-3">
          {name}
        </span>
        <span className={`shrink-0 text-xs tabular-nums ${textColor}`}>
          {percent != null ? percent.toFixed(0) + "%" : "—"}
        </span>
      </div>
      {percent != null && (
        <Progress
          aria-label={name}
          value={Math.max(0, Math.min(percent, 100))}
          className="h-1.5 bg-muted"
          indicatorClassName={color}
        />
      )}
      <div className="flex justify-between mt-1 text-xs text-zinc-400">
        <span>{used}</span>
        <span>{total}</span>
      </div>
    </div>
  );
}
