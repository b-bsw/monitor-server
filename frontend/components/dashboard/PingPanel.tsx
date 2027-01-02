"use client";
import { PanelLabel } from "./PanelLabel";
import { chartColors } from "@/lib/chartColors";
import { Button } from "@/components/ui/button";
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
  const dataMax = hasData ? Math.max(...latencies) : 0;
  const yMax = Math.max(100, Math.ceil(dataMax / 100) * 100);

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
          <PanelLabel
            panel="ping"
            className={`text-sm font-medium ${currentColor}`}
          >
            Ping to server
          </PanelLabel>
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
          className="flex flex-1 items-center gap-3 py-3"
        >
          <Sparkline
            data={latencies}
            label="Ping"
            unit=" ms"
            className="h-20 flex-1"
            color={sparkColor}
            ceiling={yMax}
          />
          <div className="flex h-20 shrink-0 flex-col justify-between text-right text-xs text-muted-foreground tabular-nums">
            <span>{yMax} ms</span>
            <span>0 ms</span>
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
