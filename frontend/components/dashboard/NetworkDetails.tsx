"use client";
import { PanelLabel } from "./PanelLabel";
import { chartColors } from "@/lib/chartColors";
import { useState, useEffect } from "react";
import { Card } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatBps, formatBytes } from "@/lib/format";
import type { NetworkInfo } from "@/types";
import { visibleLinks } from "./NetPanel";

type Sample = { time: number; rx: number; tx: number };
function TrafficGraph({ link }: { link: NetworkInfo }) {
  const { sample_ms, rate_valid, send_rate_bps, recv_rate_bps } = link;
  const [history, setHistory] = useState<Sample[]>([]);
  useEffect(() => {
    const time = sample_ms || Date.now();
    // Record each new collector snapshot once, even when rates stay constant.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHistory((old) => {
      if (rate_valid === false) return [];
      const last = old.at(-1)?.time;
      if (last === time) return old;
      const prior =
        last && time > last && time - last < 15000
          ? old.filter((s) => time - s.time <= 60000)
          : [];
      return [...prior, { time, rx: recv_rate_bps, tx: send_rate_bps }];
    });
  }, [sample_ms, rate_valid, send_rate_bps, recv_rate_bps]);
  const end = history.at(-1)?.time ?? 0;
  const peak = Math.max(1, ...history.flatMap((s) => [s.rx, s.tx]));
  return (
    <div className="space-y-2 text-xs text-muted-foreground">
      <div className="flex flex-wrap gap-3">
        <span>Last 60s</span>
        <span className="text-blue-400">
          ↓ {rate_valid === false ? "—" : formatBps(recv_rate_bps)}
        </span>
        <span className="text-green-500">
          ↑ {rate_valid === false ? "—" : formatBps(send_rate_bps)}
        </span>
      </div>
      {history.length < 2 ? (
        <p className="py-4">Waiting for traffic samples…</p>
      ) : (
        <svg
          viewBox="0 0 600 84"
          preserveAspectRatio="none"
          role="img"
          aria-label="Network traffic over 60 seconds"
          className="h-24 w-full border-b"
        >
          {(["rx", "tx"] as const).map((k) => (
            <polyline
              key={k}
              fill="none"
              stroke={k === "rx" ? chartColors.lightBlue : chartColors.green}
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
              points={history
                .map((s) =>
                  [600 - (end - s.time) / 100, 82 - (80 * s[k]) / peak].join(
                    ",",
                  ),
                )
                .join(" ")}
            />
          ))}
        </svg>
      )}
    </div>
  );
}

export function NetworkDetails({ interfaces }: { interfaces: NetworkInfo[] }) {
  const [filter, setFilter] = useState("External");
  const [selected, setSelected] = useState("");
  const visible = visibleLinks(interfaces);
  const options =
    filter === "All"
      ? interfaces
      : filter === "External"
        ? visible
        : visible.filter((n) =>
            filter === "Up" ? n.state === "up" : n.kind === filter,
          );
  const link = options.find((n) => n.interface === selected) ?? options[0];
  const speed = link?.speed_mbps;
  const utilization = (rate: number) =>
    speed && link.rate_valid !== false
      ? ((rate * 8) / 10000 / speed).toFixed(2) + "%"
      : "—";
  const pair = (a?: number, b?: number) => [a ?? "—", b ?? "—"].join(" / ");
  return (
    <Card id="network-details" className="col-span-full space-y-4">
      <div className="flex flex-wrap gap-2 items-center">
        <h2 className="text-sm font-medium mr-auto">
          <PanelLabel panel="network" className="text-sm text-inherit">
            Network details
          </PanelLabel>
        </h2>
        <Select value={filter} onValueChange={setFilter}>
          <SelectTrigger aria-label="Interface filter" className="sm:w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {[
              "External",
              "Up",
              ...new Set(visible.flatMap((n) => (n.kind ? [n.kind] : []))),
              "All",
            ].map((k) => (
              <SelectItem key={k} value={k}>
                {k === "External"
                  ? "Hide loopback"
                  : k === "All"
                    ? "All interfaces"
                    : k}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {!!link && (
          <Select value={link.interface} onValueChange={setSelected}>
            <SelectTrigger aria-label="Network interface" className="sm:w-52">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {options.map((n) => (
                <SelectItem key={n.interface} value={n.interface}>
                  {n.interface}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>
      {link ? (
        <>
          <dl className="grid grid-cols-1 gap-3 text-xs tabular-nums sm:grid-cols-2 lg:grid-cols-4">
            {Object.entries({
              Link: [link.kind, link.state, link.duplex]
                .filter(Boolean)
                .join(" · "),
              Addresses: link.addresses?.join(", "),
              MAC: link.mac,
              MTU: link.mtu,
              Speed: speed && speed + " Mbps",
              "Utilization ↓ / ↑":
                utilization(link.recv_rate_bps) +
                " / " +
                utilization(link.send_rate_bps),
              "Received / Sent":
                formatBytes(link.bytes_recv) +
                " / " +
                formatBytes(link.bytes_sent),
              "Packets ↓ / ↑": pair(link.rx_packets, link.tx_packets),
              "Errors ↓ / ↑": pair(link.rx_errors, link.tx_errors),
              "Interface drops ↓ / ↑": pair(link.rx_drops, link.tx_drops),
            }).map(([label, value]) => (
              <div key={label}>
                <dt className="text-muted-foreground mb-1">{label}</dt>
                <dd className="break-all">{value || "—"}</dd>
              </div>
            ))}
          </dl>
          <TrafficGraph key={link.interface + "-" + link.index} link={link} />
          <p className="text-xs text-muted-foreground">
            Drops are local interface counters. End-to-end packet loss requires
            a separate measurement.
          </p>
        </>
      ) : (
        <p className="text-xs text-muted-foreground">No matching interfaces</p>
      )}
    </Card>
  );
}
