"use client";
import { Button } from "@/components/ui/button";
import { useState } from "react";
import type { SystemdUnit } from "@/types";

type Filter = "all" | "running" | "stopped";

export function SystemdPanel({ units }: { units: SystemdUnit[] }) {
  const [filter, setFilter] = useState<Filter>("all");
  const running = units.filter((u) => u.running).length;
  const filtered = units.filter((u) =>
    filter === "all" ? true : filter === "running" ? u.running : !u.running,
  );

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs text-zinc-500">Systemd</span>
        <div className="flex items-center gap-3">
          <span className="text-xs text-zinc-600">
            {running}/{units.length} active
          </span>
          <div className="flex gap-1">
            {(["all", "running", "stopped"] as Filter[]).map((f) => (
              <Button
                variant="ghost"
                size="xs"
                key={f}
                onClick={() => setFilter(f)}
                className={`text-xs px-2 py-0.5 rounded transition-colors ${
                  filter === f
                    ? "text-white bg-white/10"
                    : "text-zinc-600 hover:text-zinc-400"
                }`}
              >
                {f}
              </Button>
            ))}
          </div>
        </div>
      </div>
      <div className="space-y-1 max-h-48 overflow-y-auto scrollbar-hide">
        {filtered.map((u) => (
          <div key={u.name} className="flex items-center gap-2 py-0.5">
            <span
              className={`h-1.5 w-1.5 rounded-full shrink-0 ${u.running ? "bg-green-400" : "bg-zinc-700"}`}
            />
            <span className="text-xs text-zinc-400 truncate flex-1">
              {u.name}
            </span>
            <span
              className={`text-xs shrink-0 ${u.running ? "text-green-600" : "text-zinc-700"}`}
            >
              {u.sub_state}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
