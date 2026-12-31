"use client";
import { PanelLabel } from "./PanelLabel";
import { chartColors } from "@/lib/chartColors";
import { useSampleHistory, type SampleKey } from "@/hooks/useSampleHistory";
import { Sparkline } from "@/components/ui/Sparkline";
import { formatBps, formatBytes } from "@/lib/format";
import type { NetworkInfo } from "@/types";

export function visibleLinks(rows: NetworkInfo[]) {
  return rows.filter(
    (n) => n.kind !== "Loopback" && !/^lo0?$/.test(n.interface),
  );
}
export function NetPanel({
  network: rows,
  sampleKey = rows,
}: {
  network: NetworkInfo[];
  sampleKey?: SampleKey;
}) {
  const network = visibleLinks(rows);
  const links = network.filter((n) => n.summary);
  if (!links.length)
    return (
      <PanelLabel panel="network" className="self-start">
        Network · No external interfaces
      </PanelLabel>
    );
  return (
    <Traffic
      key={links.map((n) => n.interface).join(",")}
      sampleKey={sampleKey}
      links={links}
      network={network
        .filter((n) => n.state !== "down" || n.bytes_recv || n.bytes_sent)
        .sort((a, b) => Number(links.includes(b)) - Number(links.includes(a)))}
    />
  );
}
function Traffic({
  sampleKey,
  links,
  network,
}: {
  sampleKey: SampleKey;
  links: NetworkInfo[];
  network: NetworkInfo[];
}) {
  const total = links.reduce(
    (acc, n) => ({
      send: acc.send + n.send_rate_bps,
      recv: acc.recv + n.recv_rate_bps,
    }),
    { send: 0, recv: 0 },
  );

  const sendHist = useSampleHistory(sampleKey, total.send);
  const recvHist = useSampleHistory(sampleKey, total.recv);

  return (
    <div>
      <PanelLabel panel="network" className="mb-3 pr-5">
        <span className="truncate">
          Network · {links.length === 1 ? links[0].interface : "Physical links"}
        </span>
      </PanelLabel>
      <TrafficReadings
        send={total.send}
        recv={total.recv}
        sendHist={sendHist}
        recvHist={recvHist}
      />
      {network.length > 0 && (
        <div className="space-y-1 pt-2 border-t border-white/5">
          {network.slice(0, 5).map((n) => (
            <div
              key={n.interface}
              className="flex flex-wrap gap-x-1 items-center justify-between text-xs @max-[13rem]:flex-col @max-[13rem]:items-start text-zinc-400"
            >
              <span title={n.interface} className="w-16 truncate">
                {n.interface}
              </span>
              <span className="text-green-500">
                ↑ {formatBps(n.send_rate_bps)}
              </span>
              <span className="text-blue-400">
                ↓ {formatBps(n.recv_rate_bps)}
              </span>
              <span className="text-zinc-400">{formatBytes(n.bytes_recv)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function TrafficReadings({
  send,
  recv,
  sendHist,
  recvHist,
}: {
  send?: number;
  recv?: number;
  sendHist: number[];
  recvHist: number[];
}) {
  return (
    <div className="grid grid-cols-2 @max-[13rem]:grid-cols-1 gap-4 mb-3 compact:[&_svg]:h-[34px] compact:[&_svg]:mt-1.5">
      <div>
        <div className="text-xs text-zinc-400 mb-0.5">↑ Upload</div>
        <div className="text-lg compact:text-base font-semibold text-white tabular-nums">
          {send == null ? "—" : formatBps(send)}
        </div>
        <Sparkline
          data={sendHist}
          width={100}
          height={18}
          color={chartColors.green}
        />
      </div>
      <div>
        <div className="text-xs text-zinc-400 mb-0.5">↓ Download</div>
        <div className="text-lg compact:text-base font-semibold text-white tabular-nums">
          {recv == null ? "—" : formatBps(recv)}
        </div>
        <Sparkline
          data={recvHist}
          width={100}
          height={18}
          color={chartColors.blue}
        />
      </div>
    </div>
  );
}
