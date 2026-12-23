"use client";
import { PanelLabel } from "./PanelLabel";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useState, useMemo } from "react";
import { formatBytes } from "@/lib/format";
import type { ProcessInfo } from "@/types";

type SortKey = "cpu_percent" | "mem_rss" | "name" | "pid";

const processRow =
  "grid grid-cols-[minmax(0,1fr)_4.5rem_5rem_4rem] items-center gap-2 @max-[19rem]:grid-cols-3 @max-[19rem]:gap-1";

const COLS: { key: SortKey; label: string; align: "left" | "right" }[] = [
  { key: "name", label: "Process", align: "left" },
  { key: "cpu_percent", label: "CPU", align: "right" },
  { key: "mem_rss", label: "Memory", align: "right" },
  { key: "pid", label: "PID", align: "right" },
];

export function ProcessesPanel({ processes }: { processes: ProcessInfo[] }) {
  const [sortKey, setSortKey] = useState<SortKey>("cpu_percent");
  const [asc, setAsc] = useState(false);
  const sorted = useMemo(() => {
    return [...processes]
      .sort((a, b) => {
        const av = a[sortKey];
        const bv = b[sortKey];
        const cmp =
          typeof av === "string"
            ? av.localeCompare(bv as string)
            : (av as number) - (bv as number);
        return asc ? cmp : -cmp;
      })
      .slice(0, 12);
  }, [processes, sortKey, asc]);

  function handleSort(key: SortKey) {
    if (key === sortKey) setAsc((v) => !v);
    else {
      setSortKey(key);
      setAsc(false);
    }
  }

  const SortArrow = asc ? ArrowUp : ArrowDown;
  const maxCpu = Math.max(...sorted.map((p) => p.cpu_percent), 1);
  const maxMem = Math.max(...sorted.map((p) => p.mem_rss), 1);

  return (
    <div className="h-full flex flex-col">
      {/* Header row */}
      <div
        className={`${processRow} @max-[11rem]:flex @max-[11rem]:flex-wrap @max-[11rem]:gap-x-3 mb-2`}
      >
        {COLS.map((col) => (
          <Button
            variant="ghost"
            size="xs"
            key={col.key}
            aria-pressed={sortKey === col.key}
            onClick={() => handleSort(col.key)}
            className={`px-0 gap-0 text-xs pointer-coarse:min-h-10 transition-colors cursor-pointer select-none
              ${col.align === "left" ? "min-w-0 justify-start @max-[19rem]:col-span-full" : "min-w-0 justify-end"}
              ${sortKey === col.key ? "text-zinc-300" : "text-zinc-400 hover:text-white"}`}
          >
            {col.key === "name" ? (
              <PanelLabel panel="processes" className="text-inherit">
                {col.label}
              </PanelLabel>
            ) : col.label}
            {sortKey === col.key && (
              <>
                <SortArrow className="ml-0.5 size-3" aria-hidden="true" />
                <span className="sr-only">
                  {asc ? " ascending" : " descending"}
                </span>
              </>
            )}
          </Button>
        ))}
      </div>

      {/* Rows */}
      <div className="flex-1 space-y-1.5 compact:space-y-0 overflow-visible">
        {!sorted.length && (
          <p className="text-sm text-muted-foreground">No process data</p>
        )}
        {sorted.map((p) => (
          <div key={p.pid} className={`${processRow} @max-[11rem]:grid-cols-1 compact:border-t compact:py-[5px]`}>
            <div className="min-w-0 @max-[19rem]:col-span-full compact:flex compact:flex-wrap compact:items-center compact:gap-2">
              <div className="flex items-center gap-2 compact:min-w-0 compact:flex-[2_1_8rem]">
                <span
                  title={p.name}
                  dir="auto"
                  className="text-xs text-zinc-300 truncate"
                >
                  {p.name}
                </span>
              </div>
              <div className="flex gap-1 mt-0.5 compact:flex-[1_1_4rem]">
                {/* CPU bar */}
                <div className="relative h-0.5 compact:h-1 flex-1 rounded-full bg-white/8 overflow-hidden">
                  <div
                    className="absolute inset-y-0 left-0 rounded-full bg-blue-500 motion-safe:transition-[width] motion-safe:duration-500"
                    style={{ width: `${(p.cpu_percent / maxCpu) * 100}%` }}
                  />
                </div>
                {/* Mem bar */}
                <div className="relative h-0.5 compact:h-1 flex-1 rounded-full bg-white/8 overflow-hidden">
                  <div
                    className="absolute inset-y-0 left-0 rounded-full bg-violet-500 motion-safe:transition-[width] motion-safe:duration-500"
                    style={{ width: `${(p.mem_rss / maxMem) * 100}%` }}
                  />
                </div>
              </div>
            </div>
            <span className="text-xs tabular-nums text-zinc-400 text-right wrap-anywhere @max-[11rem]:flex @max-[11rem]:flex-wrap @max-[11rem]:justify-between">
              <span className="hidden @max-[11rem]:inline">CPU</span>
              {p.cpu_percent.toFixed(1)}%
            </span>
            <span className="text-xs tabular-nums text-zinc-400 text-right wrap-anywhere @max-[11rem]:flex @max-[11rem]:flex-wrap @max-[11rem]:justify-between">
              <span className="hidden @max-[11rem]:inline">Memory</span>
              {formatBytes(p.mem_rss)}
            </span>
            <span className="text-xs tabular-nums text-zinc-400 text-right wrap-anywhere @max-[11rem]:flex @max-[11rem]:flex-wrap @max-[11rem]:justify-between">
              <span className="hidden @max-[11rem]:inline">PID</span>
              {p.pid}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
