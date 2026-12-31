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
  history: number[];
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
          className={`text-2xl @max-[7rem]:text-xl font-semibold tabular-nums leading-tight ${color}`}
        >
          {percent != null ? (
            <>
              {percent.toFixed(1)}
              <span className="text-sm text-zinc-400 ml-0.5">%</span>
            </>
          ) : (
            "—"
          )}
        </div>
        <div className="flex items-end justify-between gap-2 compact:block @max-[13rem]:flex-col @max-[13rem]:items-stretch">
          {used && <span className="text-xs text-zinc-400">{used} used</span>}
          {percent != null && (
            <div className="min-w-0 flex-1 compact:[&>svg]:h-8 compact:[&>svg]:mt-1.5">
              <Sparkline
                data={history}
                height={16}
                color={usageLineColor(panel, percent)}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
