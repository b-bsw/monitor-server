"use client";
import { Sparkline } from "@/components/ui/Sparkline";
import { usePing } from "@/hooks/useMetrics";

function ms(v: number | null) {
  return v === null ? "N/A" : `${v.toFixed(1)}ms`;
}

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

  return (
    <div className="h-full">
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs text-zinc-500">Ping to server</span>
        {running && <span className="text-xs text-zinc-600">{sent} sent</span>}
      </div>

      <div className="flex items-center gap-4">
        <div className="w-24 shrink-0">
          {!hasData && !running ? (
            <span className="text-xs text-zinc-700">N/A</span>
          ) : (
            <span
              className={`text-2xl font-semibold tabular-nums ${currentColor}`}
            >
              {current !== null ? current.toFixed(1) : "—"}
              <span className="text-sm text-zinc-500 ml-0.5">ms</span>
            </span>
          )}
        </div>

        <div className="flex-1">
          <Sparkline
            data={latencies}
            width={120}
            height={24}
            color={sparkColor}
          />
        </div>

        {running ? (
          <button
            onClick={stop}
            className="text-xs text-zinc-500 hover:text-red-400 transition-colors px-3 py-1.5 rounded border border-white/8 hover:border-red-500/30 cursor-pointer"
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
        )}
      </div>

      {
        <div className="grid grid-cols-4 gap-2 mt-3 pt-2 border-t border-white/5">
          {[
            { label: "min", val: ms(min) },
            { label: "avg", val: ms(avg) },
            { label: "max", val: ms(max) },
            { label: "loss", val: `${loss.toFixed(0)}%` },
          ].map(({ label, val }) => (
            <div key={label} className="text-center">
              <div className="text-xs text-zinc-600">{label}</div>
              <div className="text-sm text-zinc-300 tabular-nums">{val}</div>
            </div>
          ))}
        </div>
      }
    </div>
  );
}
