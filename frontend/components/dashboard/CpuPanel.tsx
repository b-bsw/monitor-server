"use client";
import { PanelLabel } from "./PanelLabel";
import { usageLineColor } from "@/lib/chartColors";
import { useSampleHistory, type SampleKey } from "@/hooks/useSampleHistory";
import { Ring } from "@/components/ui/Ring";
import { Sparkline } from "@/components/ui/Sparkline";
import type { CPUInfo, LoadAvgInfo, CPUTempInfo } from "@/types";

export function CpuPanel({
  cpu,
  sampleKey = cpu,
  load,
  temp,
}: {
  cpu: CPUInfo;
  sampleKey?: SampleKey;
  load?: LoadAvgInfo;
  temp?: CPUTempInfo;
}) {
  const history = useSampleHistory(sampleKey, cpu.usage_percent);
  const pct = cpu.usage_percent;
  const color =
    pct > 90 ? "text-red-400" : pct > 75 ? "text-yellow-400" : "text-white";
  const tempColor =
    temp && temp.celsius > 85
      ? "text-red-400"
      : temp && temp.celsius > 70
        ? "text-yellow-400"
        : "text-zinc-400";

  return (
    <div className="h-full flex flex-col justify-between">
      <div className="flex items-center gap-4 @max-[13rem]:[&>svg]:hidden compact:[&>svg]:hidden">
        <Ring value={pct} size={52} stroke={4} />
        <div className="flex-1 min-w-0 compact:[&>svg]:h-8 compact:[&>svg]:mt-1.5">
          <div className="flex flex-wrap items-center justify-between gap-1 pr-6">
            <PanelLabel panel="cpu" />
            <span className="text-xs text-zinc-400">{cpu.cores} cores</span>
          </div>
          <div
            className={`text-2xl @max-[7rem]:text-xl font-semibold tabular-nums leading-tight ${color}`}
          >
            {pct.toFixed(1)}
            <span className="text-sm text-zinc-400 ml-0.5">%</span>
          </div>
          <Sparkline
            data={history}
            height={16}
            color={usageLineColor("cpu", pct)}
          />
        </div>
      </div>

      {(load || temp?.available) && (
        <div className="mt-3 pt-3 border-t border-white/[0.06] grid grid-cols-2 @max-[14rem]:grid-cols-1 gap-x-4 gap-y-1">
          {load && (
            <>
              <div className="flex flex-wrap justify-between">
                <span className="text-xs text-zinc-400">Load 1m</span>
                <span className="text-xs tabular-nums text-zinc-400">
                  {load.load1.toFixed(2)}
                </span>
              </div>
              <div className="flex flex-wrap justify-between">
                <span className="text-xs text-zinc-400">Load 5m</span>
                <span className="text-xs tabular-nums text-zinc-400">
                  {load.load5.toFixed(2)}
                </span>
              </div>
              <div className="flex flex-wrap justify-between">
                <span className="text-xs text-zinc-400">Load 15m</span>
                <span className="text-xs tabular-nums text-zinc-400">
                  {load.load15.toFixed(2)}
                </span>
              </div>
            </>
          )}
          {temp?.available && (
            <div className="flex flex-wrap justify-between">
              <span className="text-xs text-zinc-400">Temp</span>
              <span className={`text-xs tabular-nums ${tempColor}`}>
                {temp.celsius.toFixed(0)}°C
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
