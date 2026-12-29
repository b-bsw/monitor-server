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
    <div className="h-full flex flex-col justify-between compact:@min-[58rem]:grid compact:@min-[58rem]:grid-cols-[auto_minmax(0,1fr)] compact:@min-[58rem]:gap-6 compact:@min-[58rem]:items-center">
      {/* Uptime */}
      <div>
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
          <span className="text-sm text-zinc-400">m</span>
        </div>
      </div>

      {/* Host details */}
      {host && (
        <div className="mt-3 space-y-1.5 border-t border-white/[0.06] pt-3 compact:@min-[58rem]:grid compact:@min-[58rem]:grid-cols-[1fr_1fr_1.4fr_1.75fr_1.2fr] compact:@min-[58rem]:gap-4 compact:@min-[58rem]:mt-0 compact:@min-[58rem]:space-y-0 compact:@min-[58rem]:border-0 compact:@min-[58rem]:pt-0">
          <Row
            label={host.container ? "Container" : "Host"}
            value={
              host.container &&
              /^(?:[0-9a-f]{12}|[0-9a-f]{64})$/i.test(host.hostname)
                ? "Monitor Server"
                : host.hostname
            }
          />
          <Row
            label="OS"
            value={[host.platform || host.os, host.platform_version]
              .filter(Boolean)
              .join(" ")}
          />
          <Row label="Kernel" value={host.kernel_version} />
          <Row label="CPU" value={host.cpu_model} truncate />
          {host.local_ips?.length > 0 && (
            <Row label="IP" value={host.local_ips.join(", ")} />
          )}
        </div>
      )}
    </div>
  );
}

function Row({
  label,
  value,
  truncate,
}: {
  label: string;
  value: string;
  truncate?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-2 compact:@min-[58rem]:grid compact:@min-[58rem]:min-w-0 compact:@min-[58rem]:grid-cols-1 compact:@min-[58rem]:gap-1 compact:@min-[58rem]:border-l compact:@min-[58rem]:pl-4">
      <span className="text-xs text-zinc-400 shrink-0">{label}</span>
      <span
        dir="auto"
        title={value}
        className={`text-xs text-zinc-400 text-right compact:@min-[58rem]:text-left compact:@min-[58rem]:text-sm compact:@min-[58rem]:text-foreground min-w-0 wrap-anywhere ${truncate ? "truncate" : ""}`}
      >
        {value || "—"}
      </span>
    </div>
  );
}
