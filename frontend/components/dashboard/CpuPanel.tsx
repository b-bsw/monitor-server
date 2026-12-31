"use client";
import { UsageReading } from "./UsageReading";
import { useSampleHistory, type SampleKey } from "@/hooks/useSampleHistory";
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
  const tempColor =
    temp && temp.celsius > 85
      ? "text-red-400"
      : temp && temp.celsius > 70
        ? "text-yellow-400"
        : "text-zinc-400";

  return (
    <div className="h-full flex flex-col justify-between">
      <UsageReading
        panel="cpu"
        percent={cpu.usage_percent}
        detail={cpu.cores + " cores"}
        history={history}
        expandable
      />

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
