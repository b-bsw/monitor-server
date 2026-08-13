"use client";
import { useState, useMemo } from "react";
import { formatBytes } from "@/lib/format";
import { killProcess } from "@/lib/auth";
import type { ProcessInfo } from "@/types";

type SortKey = "cpu_percent" | "mem_rss" | "name" | "pid";

const COLS: { key: SortKey; label: string; align: "left" | "right" }[] = [
  { key: "name", label: "Process", align: "left" },
  { key: "cpu_percent", label: "CPU", align: "right" },
  { key: "mem_rss", label: "Memory", align: "right" },
  { key: "pid", label: "PID", align: "right" },
];

const ACTIONS_WIDTH = "w-[52px]";

function PowerIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="13"
      height="13"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M18.36 6.64a9 9 0 1 1-12.73 0" />
      <path d="M12 2v10" />
    </svg>
  );
}

function ZapIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="13"
      height="13"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z" />
    </svg>
  );
}

function SpinnerIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="13"
      height="13"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      className="animate-spin"
    >
      <path d="M12 2a10 10 0 1 0 10 10" />
    </svg>
  );
}

function IconButton({
  onClick,
  label,
  className,
  children,
}: {
  onClick: () => void;
  label: string;
  className: string;
  children: React.ReactNode;
}) {
  return (
    <span className="relative group/tip">
      <button
        onClick={onClick}
        className={`p-1 rounded cursor-pointer transition-colors ${className}`}
      >
        {children}
      </button>
      <span
        className="pointer-events-none absolute bottom-full right-0 mb-1.5 whitespace-nowrap
          rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-zinc-200 border border-white/10
          opacity-0 scale-95 group-hover/tip:opacity-100 group-hover/tip:scale-100
          transition-all duration-100 z-10"
      >
        {label}
      </span>
    </span>
  );
}

export function ProcessesPanel({ processes }: { processes: ProcessInfo[] }) {
  const [sortKey, setSortKey] = useState<SortKey>("cpu_percent");
  const [asc, setAsc] = useState(false);
  const [killing, setKilling] = useState<number | null>(null);
  const [killError, setKillError] = useState<{
    pid: number;
    message: string;
  } | null>(null);

  function handleKill(pid: number, force: boolean) {
    setKilling(pid);
    setKillError(null);
    killProcess(pid, force)
      .catch((e) =>
        setKillError({
          pid,
          message: e instanceof Error ? e.message : "Failed",
        }),
      )
      .finally(() => setKilling(null));
  }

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
      <div className="flex items-center gap-2 mb-2 px-0.5">
        {COLS.map((col) => (
          <button
            key={col.key}
            onClick={() => handleSort(col.key)}
            className={`text-xs transition-colors cursor-pointer select-none
              ${col.key === "name" ? "flex-1 text-left" : "w-16 text-right shrink-0"}
              ${sortKey === col.key ? "text-zinc-300" : "text-zinc-600 hover:text-zinc-400"}`}
          >
            {col.label}
            {sortKey === col.key && (
              <span className="ml-0.5">{asc ? "↑" : "↓"}</span>
            )}
          </button>
        ))}
        <div className={`${ACTIONS_WIDTH} shrink-0`} />
      </div>

      {/* Rows */}
      <div className="flex-1 space-y-1.5 overflow-visible">
        {sorted.map((p) => (
          <div key={p.pid} className="flex items-center gap-2 group">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-xs text-zinc-300 truncate">{p.name}</span>
                {killError?.pid === p.pid && (
                  <span className="text-[10px] text-red-400 truncate">
                    {killError.message}
                  </span>
                )}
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
            <span className="text-xs tabular-nums text-zinc-400 w-16 text-right shrink-0">
              {p.cpu_percent.toFixed(1)}%
            </span>
            <span className="text-xs tabular-nums text-zinc-600 w-16 text-right shrink-0">
              {formatBytes(p.mem_rss)}
            </span>
            <span className="text-xs tabular-nums text-zinc-700 w-16 text-right shrink-0">
              {p.pid}
            </span>
            <div
              className={`${ACTIONS_WIDTH} flex justify-end items-center gap-1 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity`}
            >
              {killing === p.pid ? (
                <span className="text-zinc-500 p-1">
                  <SpinnerIcon />
                </span>
              ) : (
                <>
                  <IconButton
                    onClick={() => handleKill(p.pid, false)}
                    label="Terminate (SIGTERM)"
                    className="text-zinc-500 hover:text-yellow-400 hover:bg-yellow-400/10"
                  >
                    <PowerIcon />
                  </IconButton>
                  <IconButton
                    onClick={() => handleKill(p.pid, true)}
                    label="Force kill (SIGKILL)"
                    className="text-zinc-500 hover:text-red-400 hover:bg-red-400/10"
                  >
                    <ZapIcon />
                  </IconButton>
                </>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
