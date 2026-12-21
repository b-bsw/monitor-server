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
          Health · {healthy}/{health.length}
        </span>
        <Button variant="ghost" size="xs" className="@max-[13rem]:px-0 @max-[13rem]:whitespace-normal @max-[13rem]:h-auto" asChild>
          <Link href="/settings#health-checks">
            {health.length ? "Manage" : "Add health check"}
          </Link>
        </Button>
      </div>
      {!health.length && (
        <p className="text-xs text-zinc-400">No active checks</p>
      )}
      <div className="space-y-2">
        {health.map((h) => (
          <div key={h.id} className="flex flex-wrap items-center gap-2">
            <span
              className={`h-1.5 w-1.5 rounded-full shrink-0 ${h.healthy ? "bg-green-400" : "bg-red-500"}`}
            />
            <span title={h.name} className="text-sm text-zinc-300 truncate flex-1 @max-[13rem]:basis-3/4">
              {h.name}
            </span>
            <Badge variant="outline" className="tabular-nums text-xs">
              {h.status_code > 0 ? h.status_code : "—"}
            </Badge>
            <span
              className={`text-xs tabular-nums shrink-0 ${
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
