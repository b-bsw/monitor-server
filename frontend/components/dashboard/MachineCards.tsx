"use client";
import { LocalDashboard } from "./LocalDashboard";
import Link from "next/link";
import { LiveLayout } from "./LiveLayout";
import { HealthPanel } from "./HealthPanel";
import { PingPanel } from "./PingPanel";
import { PanelLabel } from "./PanelLabel";
import { useMachines } from "../machines/MachineProvider";
import { status, type Machine } from "../machines/model";
import { Ring } from "@/components/ui/Ring";
import { Sparkline } from "@/components/ui/Sparkline";
import { chartColors, usageLineColor } from "@/lib/chartColors";
import { formatBytes, formatBps } from "@/lib/format";
import { useData } from "@/hooks/useData";
import { Card } from "@/components/ui/card";

export function BackendChecks() {
  const { overview } = useMachines();
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card className="p-4">
        <HealthPanel health={overview?.health ?? []} />
      </Card>
      <Card className="p-4">
        <PingPanel />
      </Card>
    </div>
  );
}
type Point = { Time: number; Values: Record<string, { Avg: number }> };
export function MachineCards({
  machine: n,
  tv = false,
}: {
  machine: Machine;
  tv?: boolean;
}) {
  const { overview } = useMachines();
  if (n.Local)
    return (
      <LocalDashboard
        metrics={n.Local}
        health={overview?.health ?? []}
        tv={tv}
      />
    );
  return <BeszelCards machine={n} tv={tv} />;
}
function BeszelCards({
  machine: n,
  tv = false,
}: {
  machine: Machine;
  tv?: boolean;
}) {
  const { overview, primary } = useMachines();
  const { data } = useData<Point[]>(
    "/api/nodes/" + n.ID + "/history?hours=1",
    30000,
  );
  const v = n.Values;
  const base = "/dashboard?node=" + n.ID;
  function spark(metric: string, color: string, max?: number) {
    const points = (data ?? [])
      .filter((p) => p.Time !== n.Updated && p.Values[metric])
      .map((p) => p.Values[metric].Avg);
    if (v[metric] != null) points.push(v[metric]);
    return (
      <Sparkline data={points} color={color} height={32} maxOverride={max} />
    );
  }
  function reading(
    panel: "cpu" | "memory" | "disk",
    key: string,
    detail?: string,
  ) {
    const value = v[key];
    if (value == null && !detail) return;
    return (
      <Link
        data-panel-trigger=""
        className="flex h-full items-center gap-4"
        href={base + "&tab=History&metric=" + key}
      >
        {value != null && <Ring value={value} size={52} stroke={4} />}
        <div className="min-w-0 flex-1">
          <PanelLabel panel={panel} />
          <div
            className={`text-2xl font-semibold tabular-nums ${value > 90 ? "text-red-400" : value > 75 ? "text-yellow-400" : "text-white"}`}
          >
            {value == null ? "—" : value.toFixed(1) + "%"}
          </div>
          {detail && <div className="text-xs text-zinc-400">{detail}</div>}
          {spark(
            key,
            panel === "disk" ? chartColors.cyan : usageLineColor(panel, value),
            100,
          )}
        </div>
      </Link>
    );
  }
  const sensors = Object.entries(n.Temperatures ?? {}).filter(
    ([, x]) => x != null,
  );
  const containers = n.Docker.containers;
  const primaryHere = primary === n.ID;
  const rx = v["RX B/s"],
    tx = v["TX B/s"];
  const capacity = (
    name: string,
    unit: string,
    format: (x: number) => string,
  ) => {
    const used = v[name + " used " + unit],
      total = v[name + " total " + unit];
    return used == null && total == null
      ? undefined
      : [used, total].map((x) => (x == null ? "—" : format(x))).join(" / ");
  };
  return (
    <>
      <div className="mb-2 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
        <span className="font-medium text-foreground">{n.Name}</span>
        {n.Kind} · {status(n)} ·{" "}
        {n.Updated ? new Date(n.Updated * 1000).toLocaleString() : "No sample"}
      </div>
      <LiveLayout
        machineId={n.ID}
        tv={tv}
        cpu={reading("cpu", "CPU")}
        memory={reading(
          "memory",
          "RAM",
          capacity("RAM", "bytes", (x) => formatBytes(x)),
        )}
        disk={reading(
          "disk",
          "Disk",
          capacity("Disk", "GiB", (x) => x.toFixed(2) + " GiB"),
        )}
        network={
          rx != null || tx != null ? (
            <Link
              data-panel-trigger=""
              href={
                base +
                "&tab=History&metric=" +
                (rx != null ? "RX" : "TX") +
                "%20B%2Fs"
              }
            >
              <PanelLabel panel="network" />
              <div className="mt-2 grid grid-cols-2 gap-3 text-sm tabular-nums">
                <div className="text-emerald-400">
                  ↓ {formatBps(rx)}
                  {spark("RX B/s", chartColors.green)}
                </div>
                <div className="text-blue-400">
                  ↑ {formatBps(tx)}
                  {spark("TX B/s", chartColors.blue)}
                </div>
              </div>
            </Link>
          ) : undefined
        }
        temperature={
          sensors.length ? (
            <div>
              <PanelLabel panel="temperature" />
              <dl className="mt-3 grid gap-x-6 gap-y-2 @md:grid-cols-2 text-xs">
                {sensors.map(([key, t]) => (
                  <div key={key} className="flex justify-between gap-2">
                    <dt className="wrap-anywhere text-zinc-400">
                      {key.replaceAll("_", " ")}
                    </dt>
                    <dd className="whitespace-nowrap tabular-nums">{t} °C</dd>
                  </div>
                ))}
              </dl>
            </div>
          ) : undefined
        }
        containers={
          containers ? (
            <Link data-panel-trigger="" href={base + "&tab=Containers"}>
              <PanelLabel panel="containers">
                Docker · {containers.length} · {n.Docker.state}
              </PanelLabel>
              <ul className="mt-3 grid max-h-56 gap-2 overflow-y-auto text-xs">
                {containers.map((c) => (
                  <li key={c.name} className="flex justify-between gap-2">
                    <span className="truncate">{c.name}</span>
                    <span
                      className={
                        c.health === "unhealthy"
                          ? "text-red-400"
                          : "text-zinc-400"
                      }
                    >
                      {c.health === "unhealthy" ? c.health : c.status}
                    </span>
                  </li>
                ))}
              </ul>
            </Link>
          ) : undefined
        }
        health={
          primaryHere ? (
            <HealthPanel health={overview?.health ?? []} />
          ) : undefined
        }
        ping={primaryHere ? <PingPanel /> : undefined}
        footer={
          <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-400">
            <PanelLabel panel="footer" />
            Beszel · {n.State} · Docker {n.Docker.state}
            <Link className="ml-auto text-white" href={base + "&tab=Summary"}>
              Details →
            </Link>
          </div>
        }
      />
    </>
  );
}
