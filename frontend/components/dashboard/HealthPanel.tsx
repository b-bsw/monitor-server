import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import Link from "next/link";
import type { HealthResult } from "@/types";

export function HealthPanel({ health }: { health: HealthResult[] }) {
  const healthy = health.filter((h) => h.healthy).length;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between mb-3">
        <span className="text-xs text-zinc-400">
          Health ·{" "}
          <span className="tabular-nums">
            {healthy}/{health.length}
          </span>
        </span>
        <Button
          variant="ghost"
          size="xs"
          className="@max-[13rem]:px-0 @max-[13rem]:whitespace-normal @max-[13rem]:h-auto"
          asChild
        >
          <Link href="/settings#health-checks">
            {health.length ? "Manage" : "Add health check"}
          </Link>
        </Button>
      </div>
      {!health.length && (
        <p className="text-xs text-zinc-400">No active checks</p>
      )}
      <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-2 tabular-nums">
        {health.map((h) => (
          <div
            key={h.id}
            className="col-span-full grid grid-cols-subgrid items-center gap-x-2 gap-y-1"
          >
            <div className="flex min-w-0 items-center gap-2 @max-[13rem]:col-span-full">
              <span
                aria-hidden="true"
                className={`size-1.5 shrink-0 rounded-full ${h.healthy ? "bg-green-400" : "bg-red-500"}`}
              />
              <span
                title={h.name}
                dir="auto"
                className={`truncate text-sm text-zinc-300 ${h.healthy ? "" : "compact:text-destructive"}`}
              >
                {h.name}
              </span>
              <span className="sr-only">
                {h.healthy ? "Healthy" : "Unhealthy"}
              </span>
            </div>
            <Badge
              variant="outline"
              className="min-w-10 justify-self-end @max-[13rem]:col-start-2"
            >
              {h.status_code > 0 ? h.status_code : "—"}
            </Badge>
            <span
              className={`min-w-[7ch] text-right text-xs whitespace-nowrap ${
                h.latency_ms >= 200 ? "text-yellow-500" : "text-zinc-400"
              }`}
            >
              {h.latency_ms > 0 ? `${h.latency_ms}ms` : "—"}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
