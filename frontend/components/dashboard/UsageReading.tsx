import type { Reading } from "@/lib/chartData";
import { Ring } from "@/components/ui/Ring";
import { Sparkline } from "@/components/ui/Sparkline";
import { usageLineColor } from "@/lib/chartColors";
import { PanelLabel } from "./PanelLabel";

export function UsageReading({
  panel,
  percent,
  history,
  detail,
  used,
  expandable,
}: {
  panel: "cpu" | "memory";
  percent?: number;
  history: number[] | Reading[];
  detail?: string;
  used?: string;
  expandable?: boolean;
}) {
  const color =
    percent != null && percent > 90
      ? "text-red-400"
      : percent != null && percent > 75
        ? "text-yellow-400"
        : "text-white";
  return (
    <div className="flex items-center gap-4 @max-[13rem]:[&>svg]:hidden compact:[&>svg]:hidden">
      {percent != null && <Ring value={percent} size={52} stroke={4} />}
      <div className="flex-1 min-w-0">
        <div
          className={`flex flex-wrap items-center justify-between gap-1 ${expandable ? "pr-6" : ""}`}
        >
          <PanelLabel panel={panel} />
          {detail && <span className="text-xs text-zinc-400">{detail}</span>}
        </div>
        <div
          className={`mt-1 flex flex-wrap items-baseline text-2xl tracking-tight @max-[7rem]:text-xl font-semibold tabular-nums leading-tight ${color}`}
        >
          {percent != null ? (
            <>
              {percent.toFixed(1)}
              <span className="text-sm text-zinc-400 ml-0.5">%</span>
            </>
          ) : (
            "—"
          )}
          {used && (
            <span className="ml-2 text-xs font-normal tracking-normal text-muted-foreground">
              {used} used
            </span>
          )}
        </div>
        {percent != null && (
          <Sparkline
            data={history}
            label={panel === "cpu" ? "CPU" : "Memory"}
            className="mt-2 h-7 compact:h-16"
            color={usageLineColor(panel, percent)}
          />
        )}
      </div>
    </div>
  );
}
