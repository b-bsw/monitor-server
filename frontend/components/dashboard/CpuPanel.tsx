"use client";
import { CpuTemperatureLine } from "./CpuTemperature";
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
        <div className="mt-3 pt-2 border-t border-white/[0.06]">
          {temp?.available && <CpuTemperatureLine value={temp.celsius} />}
          {load && (
            <dl className="mt-2 flex flex-wrap justify-between gap-x-2 gap-y-1 text-xs text-zinc-400">
              {(
                [
                  ["1m", load.load1],
                  ["5m", load.load5],
                  ["15m", load.load15],
                ] as const
              ).map(([period, value]) => (
                <div key={period} className="flex gap-1.5">
                  <dt>Load {period}</dt>
                  <dd className="tabular-nums">{value.toFixed(2)}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      )}
    </div>
  );
}
