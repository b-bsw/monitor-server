"use client";
import { chartColors } from "@/lib/chartColors";
import { Button } from "@/components/ui/button";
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
  const yLabels = yMax === 100 ? [100, 0] : [yMax, yMax / 2, 0];
  const sparkColor =
    avg === null
      ? chartColors.muted
      : avg < 20
        ? chartColors.green
        : avg < 100
          ? chartColors.yellow
          : chartColors.red;
  const currentColor =
    current === null
      ? "text-muted-foreground"
      : current < 20
        ? "text-green-400"
        : current < 100
          ? "text-yellow-400"
          : "text-red-400";
  const showOverlay = sent === 0 && !running;

  return (
    <div className="h-full flex flex-col relative">
      <div className="flex flex-wrap items-center justify-between gap-y-1 pb-3 border-b border-white/5">
        <div className="flex flex-wrap items-center gap-1.5">
          <ArrowUpRight size={14} className={currentColor} />
          <span className={`text-sm font-medium ${currentColor}`}>
            Ping to server
          </span>
          {running && (
            <span className="text-xs text-zinc-400 ml-1">{sent} sent</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {showOverlay ? (
            <span className="text-xs text-zinc-400">—</span>
          ) : (
            <span className="text-sm font-semibold tabular-nums text-white">
              {current !== null ? current.toFixed(1) : "—"}
              <span className="text-zinc-400 ml-0.5">ms</span>
            </span>
          )}
          {!showOverlay &&
            (running ? (
              <Button
                variant="outline"
                size="xs"
                onClick={stop}
                className="hover:text-red-400 pointer-coarse:min-h-10"
              >
                stop
              </Button>
            ) : (
              <Button
                variant="outline"
                size="xs"
                className="pointer-coarse:min-h-10"
                onClick={start}
              >
                ping
              </Button>
            ))}
        </div>
      </div>

      <div className="relative flex flex-1 flex-col">
        {showOverlay && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/10 backdrop-blur-xs">
            <Button
              variant="outline"
              className="pointer-coarse:min-h-11"
              onClick={start}
            >
              ping
            </Button>
          </div>
        )}
        <div
          aria-hidden={showOverlay}
          className="flex-1 flex items-stretch gap-10 @max-[14rem]:gap-2 py-3 w-full overflow-hidden"
        >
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
            className="relative w-16 text-xs text-zinc-400 tabular-nums leading-none shrink-0"
            style={{ height: SPARK_HEIGHT }}
          >
            {yLabels.map((v) => (
              <span
                key={v}
                className="absolute right-0 -translate-y-1/2"
                style={{ top: sparklineY(v, yMax, SPARK_HEIGHT) }}
              >
                {v}ms
              </span>
            ))}
          </div>
        </div>

        <div
          aria-hidden={showOverlay}
          className="grid grid-cols-4 @max-[14rem]:grid-cols-2 @max-[8rem]:grid-cols-1 gap-2 pt-2 border-t border-white/5"
        >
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
      </div>
    </div>
  );
}
