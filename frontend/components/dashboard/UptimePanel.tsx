import { MachineStrip } from "./MachineStrip";
import { PanelLabel } from "./PanelLabel";
import type { UptimeInfo, HostInfo } from "@/types";

export function UptimePanel({
  uptime,
  host,
}: {
  uptime: UptimeInfo;
  host?: HostInfo;
}) {
  return (
    <MachineStrip
      fields={
        host
          ? [
              {
                label: host.container ? "Container" : "Host",
                value:
                  host.container &&
                  /^(?:[0-9a-f]{12}|[0-9a-f]{64})$/i.test(host.hostname)
                    ? "Monitor Server"
                    : host.hostname,
              },
              {
                label: "OS",
                value: [host.platform || host.os, host.platform_version]
                  .filter(Boolean)
                  .join(" "),
              },
              { label: "Kernel", value: host.kernel_version },
              { label: "CPU", value: host.cpu_model, truncate: true },
              ...(host.local_ips?.length
                ? [{ label: "IP", value: host.local_ips.join(", ") }]
                : []),
            ]
          : undefined
      }
    >
      <PanelLabel panel="uptime" className="mb-1" />
      <div className="flex flex-wrap items-baseline gap-1 tabular-nums compact:@min-[58rem]:[&>.text-2xl]:text-base">
        {uptime.days > 0 && (
          <>
            <span className="text-2xl font-semibold text-white">
              {uptime.days}
            </span>
            <span className="text-sm text-zinc-400 mr-1">d</span>
          </>
        )}
        <span className="text-2xl font-semibold text-white">
          {String(uptime.hours).padStart(2, "0")}
        </span>
        <span className="text-sm text-zinc-400">h</span>
        <span className="text-2xl font-semibold text-white">
          {String(uptime.minutes).padStart(2, "0")}
        </span>
        <span className="text-sm text-zinc-400 mr-1">m</span>
        <span className="text-2xl font-semibold text-white">
          {String(uptime.seconds % 60).padStart(2, "0")}
        </span>
        <span className="text-sm text-zinc-400">s</span>
      </div>
    </MachineStrip>
  );
}
