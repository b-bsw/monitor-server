"use client";
import { ArrowUpRight } from "lucide-react";
import { Sparkline, sparklineY } from "@/components/ui/Sparkline";
import { usePing } from "@/hooks/useMetrics";

function ms(v: number | null) {
  return v === null ? "N/A" : `${v.toFixed(1)}ms`;
}

const SPARK_HEIGHT = 56;

export function PingPanel() {
  const {
    latencies,
    current,
    min,
    max,
    avg,
    loss,
    sent,
    running,
    start,
    stop,
  } = usePing();
  const hasData = latencies.length > 0;
  const dataMax = hasData ? Math.max(...latencies) : 0;
  const yMax = Math.max(100, Math.ceil(dataMax / 100) * 100);
  const yLabels = Array.from(
    { length: yMax / 100 + 1 },
    (_, i) => i * 100,
  ).reverse();
  const sparkColor =
    avg === null
      ? "#52525b"
      : avg < 20
        ? "#22c55e"
        : avg < 100
          ? "#eab308"
          : "#ef4444";
  const currentColor =
    current === null
      ? "text-red-400"
      : current < 20
        ? "text-green-400"
        : current < 100
          ? "text-yellow-400"
          : "text-red-400";
  const showOverlay = !hasData && !running;

  return (
    <div className="h-full flex flex-col relative">
      {/* overlay */}
      {showOverlay && (
        <div className="absolute -inset-4 flex items-center justify-center bg-black/10 backdrop-blur-xs z-10 rounded-xl">
          <button
            onClick={start}
            className="text-sm text-zinc-200 hover:text-white transition-colors px-5 py-2 rounded-lg border border-white/10 hover:border-white/25 bg-white/5 hover:bg-white/10 cursor-pointer"
          >
            ping
          </button>
        </div>
      )}

      <div className="flex items-center justify-between pb-3 border-b border-white/5">
        <div className="flex items-center gap-1.5">
          <ArrowUpRight size={14} className={currentColor} />
          <span className={`text-sm font-medium ${currentColor}`}>
            Ping to server
          </span>
          {running && (
            <span className="text-xs text-zinc-400 ml-1">{sent} sent</span>
          )}
        </div>

        <div className="flex items-center gap-3">
          {!hasData && !running ? (
            <span className="text-xs text-zinc-400">N/A</span>
          ) : (
            <span className="text-sm font-semibold tabular-nums text-white">
              {current !== null ? current.toFixed(1) : "—"}
              <span className="text-zinc-400 ml-0.5">ms</span>
            </span>
          )}
          {!showOverlay &&
            (running ? (
              <button
                onClick={stop}
                className="text-xs text-zinc-400 hover:text-red-400 transition-colors px-3 py-1.5 rounded border border-white/8 hover:border-red-500/30 cursor-pointer"
              >
                stop
              </button>
            ) : (
              <button
                onClick={start}
                className="text-xs text-zinc-400 hover:text-white transition-colors px-3 py-1.5 rounded border border-white/8 hover:border-white/20 cursor-pointer"
              >
                ping
              </button>
            ))}
        </div>
      </div>

      <div className="flex-1 flex items-stretch gap-10 py-3 w-full overflow-hidden">
        <div className="flex-1 min-w-0">
          <Sparkline
            data={latencies}
            width={280}
            height={SPARK_HEIGHT}
            color={sparkColor}
            maxOverride={yMax}
          />
        </div>
        <div
          className="relative w-10 text-[10px] text-zinc-400 tabular-nums leading-none shrink-0"
          style={{ height: SPARK_HEIGHT }}
        >
          {yLabels.map((v) => (
            <span
              key={v}
              className="absolute -translate-y-1/2"
              style={{ top: sparklineY(v, yMax, SPARK_HEIGHT) }}
            >
              {v}ms
            </span>
          ))}
        </div>
      </div>

      {
        <div className="grid grid-cols-4 gap-2 pt-2 border-t border-white/5">
          {[
            { label: "min", val: ms(min) },
            { label: "avg", val: ms(avg) },
            { label: "max", val: ms(max) },
            { label: "loss", val: `${loss.toFixed(0)}%` },
          ].map(({ label, val }) => (
            <div key={label} className="text-center">
              <div className="text-xs text-zinc-400">{label}</div>
              <div className="text-sm text-zinc-300 tabular-nums">{val}</div>
            </div>
          ))}
        </div>
      }
    </div>
  );
}
