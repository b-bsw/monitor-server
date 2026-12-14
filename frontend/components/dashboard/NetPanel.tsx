"use client";
import { useEffect, useState } from "react";
import { Sparkline } from "@/components/ui/Sparkline";
import { formatBps, formatBytes } from "@/lib/format";
import type { NetworkInfo } from "@/types";

export function visibleLinks(rows: NetworkInfo[]) {
  return rows.filter(
    (n) => n.kind !== "Loopback" && !/^lo0?$/.test(n.interface),
  );
}
export function NetPanel({ network: rows }: { network: NetworkInfo[] }) {
  const network = visibleLinks(rows);
  const physical = network.filter((n) => n.kind === "Physical");
  const primary =
    network.find((n) => n.state === "up" && n.addresses?.length) ??
    network.find((n) => n.state === "up") ??
    network[0];
  const links = physical.length ? physical : primary ? [primary] : [];
  if (!links.length)
    return (
      <div className="text-xs text-muted-foreground">
        Network · No external interfaces
      </div>
    );
  return (
    <Traffic
      key={links.map((n) => n.interface).join(",")}
      links={links}
      network={network}
    />
  );
}
function Traffic({
  links,
  network,
}: {
  links: NetworkInfo[];
  network: NetworkInfo[];
}) {
  const [sendHist, setSendHist] = useState<number[]>([]);
  const [recvHist, setRecvHist] = useState<number[]>([]);

  const total = links.reduce(
    (acc, n) => ({
      send: acc.send + n.send_rate_bps,
      recv: acc.recv + n.recv_rate_bps,
    }),
    { send: 0, recv: 0 },
  );

  useEffect(() => {
    // This effect intentionally records each external metrics sample.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSendHist((h) => [...h.slice(-59), total.send]);
    setRecvHist((h) => [...h.slice(-59), total.recv]);
  }, [total.send, total.recv]);

  return (
    <div>
      <div className="text-xs text-zinc-400 mb-3 truncate pr-5">
        Network · {links.length === 1 ? links[0].interface : "Physical links"}
      </div>
      <div className="grid grid-cols-2 gap-4 mb-3">
        <div>
          <div className="text-xs text-zinc-400 mb-0.5">↑ Upload</div>
          <div className="text-lg font-semibold text-white tabular-nums">
            {formatBps(total.send)}
          </div>
          <Sparkline data={sendHist} width={100} height={18} color="#22c55e" />
        </div>
        <div>
          <div className="text-xs text-zinc-400 mb-0.5">↓ Download</div>
          <div className="text-lg font-semibold text-white tabular-nums">
            {formatBps(total.recv)}
          </div>
          <Sparkline data={recvHist} width={100} height={18} color="#3b82f6" />
        </div>
      </div>
      {network.length > 0 && (
        <div className="space-y-1 pt-2 border-t border-white/5">
          {network.slice(0, 5).map((n) => (
            <div
              key={n.interface}
              className="flex items-center justify-between text-xs text-zinc-400"
            >
              <span className="w-16 truncate">{n.interface}</span>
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
