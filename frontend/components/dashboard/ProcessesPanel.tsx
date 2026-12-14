"use client";
import { Button } from "@/components/ui/button";
import { useState, useMemo } from "react";
import { formatBytes } from "@/lib/format";
import type { ProcessInfo } from "@/types";

type SortKey = "cpu_percent" | "mem_rss" | "name" | "pid";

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

  const maxCpu = Math.max(...sorted.map((p) => p.cpu_percent), 1);
  const maxMem = Math.max(...sorted.map((p) => p.mem_rss), 1);

  return (
    <div className="h-full flex flex-col">
      {/* Header row */}
      <div className="flex items-center gap-2 max-[380px]:gap-1 mb-2 px-0.5">
        {COLS.map((col) => (
          <Button
            variant="ghost"
            size="xs"
            key={col.key}
            onClick={() => handleSort(col.key)}
            className={`px-0 gap-0 text-xs transition-colors cursor-pointer select-none
              ${col.key === "name" ? "flex-1 justify-start" : "w-16 max-[380px]:w-13 justify-end shrink-0"}
              ${sortKey === col.key ? "text-zinc-300" : "text-zinc-400 hover:text-white"}`}
          >
            {col.label}
            {sortKey === col.key && (
              <span className="ml-0.5">{asc ? "↑" : "↓"}</span>
            )}
          </Button>
        ))}
      </div>

      {/* Rows */}
      <div className="flex-1 space-y-1.5 overflow-visible">
        {sorted.map((p) => (
          <div key={p.pid} className="flex items-center gap-2 max-[380px]:gap-1 group">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-xs text-zinc-300 truncate">{p.name}</span>
              </div>
              <div className="flex gap-1 mt-0.5">
                {/* CPU bar */}
                <div className="relative h-0.5 flex-1 rounded-full bg-white/8 overflow-hidden">
                  <div
                    className="absolute inset-y-0 left-0 rounded-full bg-blue-500 transition-all duration-500"
                    style={{ width: `${(p.cpu_percent / maxCpu) * 100}%` }}
                  />
                </div>
                {/* Mem bar */}
                <div className="relative h-0.5 flex-1 rounded-full bg-white/8 overflow-hidden">
                  <div
                    className="absolute inset-y-0 left-0 rounded-full bg-violet-500 transition-all duration-500"
                    style={{ width: `${(p.mem_rss / maxMem) * 100}%` }}
                  />
                </div>
              </div>
            </div>
            <span className="text-xs tabular-nums text-zinc-400 w-16 max-[380px]:w-13 text-right shrink-0">
              {p.cpu_percent.toFixed(1)}%
            </span>
            <span className="text-xs tabular-nums text-zinc-400 w-16 max-[380px]:w-13 text-right shrink-0">
              {formatBytes(p.mem_rss)}
            </span>
            <span className="text-xs tabular-nums text-zinc-400 w-16 max-[380px]:w-13 text-right shrink-0">
              {p.pid}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
