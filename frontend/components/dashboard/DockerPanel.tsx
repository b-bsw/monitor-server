import { PanelLabel } from "./PanelLabel";
import type { ContainerInfo } from "@/types";

function failedExit(c: ContainerInfo) {
  return !c.running && /^exited \([1-9]\d*\)/i.test(c.status);
}

export function DockerPanel({ containers }: { containers: ContainerInfo[] }) {
  const running = containers.filter((c) => c.running).length;
  const failed = containers.filter(failedExit);

  // sort: failed first, then running
  const sorted = [
    ...failed,
    ...containers.filter((c) => !c.running && !failedExit(c)),
    ...containers.filter((c) => c.running),
  ];

  return (
    <div className="h-full flex flex-col">
      <div className="flex flex-wrap items-center justify-between mb-3">
        <PanelLabel panel="containers">Docker</PanelLabel>
        <div className="flex flex-wrap items-center gap-2">
          {failed.length > 0 && (
            <span className="text-xs text-red-400 font-medium">
              {failed.length} failed
            </span>
          )}
          <span className="text-xs text-zinc-400 tabular-nums">
            {running}/{containers.length}
          </span>
        </div>
      </div>
      {containers.length === 0 ? (
        <div className="text-xs text-zinc-400 py-2">No containers</div>
      ) : (
        <div className="flex-1 space-y-2 overflow-hidden">
          {sorted.map((c) => {
            const isFailed = failedExit(c);
            return (
              <div key={c.id}>
                <div className="flex items-center gap-2">
                  <span
                    className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                      c.running
                        ? "bg-emerald-400"
                        : isFailed
                          ? "bg-red-500"
                          : "bg-zinc-600"
                    }`}
                  />
                  <span
                    title={c.name}
                    dir="auto"
                    className="text-sm text-zinc-300 truncate flex-1"
                  >
                    {c.name}
                  </span>
                  <span
                    className={`text-xs shrink-0 ${
                      c.running
                        ? "text-emerald-400"
                        : isFailed
                          ? "text-red-400"
                          : "text-zinc-400"
                    }`}
                  >
                    {isFailed ? "failed" : c.running ? "up" : "down"}
                  </span>
                </div>
                {!!c.ports?.length && (
                  <div className="ml-3.5 mt-0.5 flex flex-wrap gap-1">
                    {c.ports.map((p, i) => (
                      <span
                        key={`${p.host_port}-${p.internal}-${i}`}
                        className="text-xs text-zinc-400 tabular-nums bg-white/4 rounded px-1.5 py-0.5"
                      >
                        {p.host_ip && p.host_ip + ":"}
                        {p.host_port}→{p.internal}/{p.proto}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
