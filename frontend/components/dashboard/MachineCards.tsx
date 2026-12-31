"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { LocalDashboard } from "./LocalDashboard";
import { hasHardware, speedLabel } from "./hardware";
import { LiveLayout } from "./LiveLayout";
import { HealthPanel } from "./HealthPanel";
import { PingPanel } from "./PingPanel";
import { PanelLabel } from "./PanelLabel";
import { MachineStrip } from "./MachineStrip";
import { DiskRates } from "./DiskDetails";
import { DiskUsage } from "./DiskPanel";
import { UsageReading } from "./UsageReading";
import { TrafficReadings } from "./NetPanel";
import { SystemHealthPanel } from "./SystemHealthPanel";
import { healthScore, series, type HistoryPoint } from "./snapshot";
import { live, problem } from "../fleet/inventory";
import { useMachines } from "../machines/MachineProvider";
import {
  displayID,
  sourceLabel,
  uptimeLabel,
  machineName,
  type Container,
  type Machine,
} from "../machines/model";
import { Sparkline } from "@/components/ui/Sparkline";
import { chartColors } from "@/lib/chartColors";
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

type Props = { machine: Machine; tv?: boolean };

export function MachineCards({ machine, tv }: Props) {
  const { overview } = useMachines();
  if (machine.Local) {
    const health = overview?.health ?? [];
    return (
      <LocalDashboard
        node={machine}
        health={health}
        score={healthScore(machine, health)}
        tv={tv}
      />
    );
  }
  return <BeszelCards machine={machine} tv={tv} />;
}

function TrendStats({ values, period }: { values: number[]; period: string }) {
  if (values.length < 2) return null;
  const avg = values.reduce((a, b) => a + b, 0) / values.length;
  return (
    <div className="mt-3 flex flex-wrap justify-between gap-2 border-t border-white/[0.06] pt-3 text-xs tabular-nums text-zinc-400">
      <span>
        {period} avg{" "}
        <span className="ml-1 text-zinc-200">{avg.toFixed(1)}%</span>
      </span>
      <span>
        {period} peak{" "}
        <span className="ml-1 text-zinc-200">
          {Math.max(...values).toFixed(1)}%
        </span>
      </span>
    </div>
  );
}

function ContainerList({
  containers,
  href,
}: {
  containers: Container[];
  href: string;
}) {
  const issues = containers.filter(problem);
  const rows = [...issues, ...containers.filter((c) => !problem(c))];
  return (
    <Link data-panel-trigger="" className="block min-w-0" href={href}>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-zinc-400">
        <PanelLabel panel="containers" className="mr-auto">
          Docker
        </PanelLabel>
        {!!issues.length && (
          <span className="text-red-400">
            {issues.length} {issues.length === 1 ? "issue" : "issues"}
          </span>
        )}
        <span className="tabular-nums">
          {containers.length}{" "}
          {containers.length === 1 ? "container" : "containers"}
        </span>
        <ArrowUpRight aria-hidden className="size-3.5" />
      </div>
      {!rows.length ? (
        <p className="text-xs text-zinc-400">No containers</p>
      ) : (
        <div className="max-h-56 overflow-y-auto">
          <div className="grid grid-cols-[minmax(0,1fr)_5rem] @min-[24rem]:grid-cols-[minmax(0,1fr)_4rem_6rem_6rem] items-center gap-x-2 gap-y-2 text-xs tabular-nums text-zinc-400">
            <span>Container</span>
            <span className="hidden text-right @min-[24rem]:block">CPU</span>
            <span className="hidden text-right @min-[24rem]:block">Memory</span>
            <span className="text-right">Status</span>
            {rows.map((c) => (
              <div key={c.name} className="contents">
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className={`size-1.5 shrink-0 rounded-full ${problem(c) ? "bg-red-500" : c.status ? "bg-emerald-400" : "bg-zinc-500"}`}
                  />
                  <span
                    dir="auto"
                    className="truncate text-sm text-zinc-300"
                    title={c.name}
                  >
                    {c.name}
                  </span>
                </span>
                <span className="hidden text-right @min-[24rem]:block">
                  {c.cpu_percent == null ? "—" : c.cpu_percent.toFixed(1) + "%"}
                </span>
                <span className="hidden text-right @min-[24rem]:block">
                  {c.memory_mib == null
                    ? "—"
                    : c.memory_mib.toFixed(1) + " MiB"}
                </span>
                <span
                  title={c.status}
                  className={`truncate text-right ${problem(c) ? "text-red-400" : c.status ? "text-emerald-400" : "text-muted-foreground"}`}
                >
                  {c.health === "unhealthy"
                    ? "unhealthy"
                    : problem(c)
                      ? c.status
                      : c.status
                        ? "up"
                        : "—"}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </Link>
  );
}

function BeszelCards({ machine: n, tv }: Props) {
  const { overview, primary, recent } = useMachines();
  const realtime = n.Source === "live";
  const period = realtime ? "60s" : "1h";
  const { data = [] } = useData<HistoryPoint[]>(
    realtime ? "" : "/api/nodes/" + n.ID + "/history?hours=1",
    30000,
  );
  const v = n.Values;
  const base = "/dashboard?node=" + encodeURIComponent(n.ID);
  const history = (key: string) =>
    base + "&tab=History&metric=" + encodeURIComponent(key);
  const historyPoints = realtime ? (recent.get(n.ID) ?? []) : data;
  const points = (key: string) => series(n, historyPoints, key);
  const sensors = Object.entries(n.Temperatures ?? {}).filter(
    ([, x]) => x != null,
  );
  const containers = n.Docker.containers;
  const primaryHere = primary === n.ID;
  const health = primaryHere ? (overview?.health ?? []) : [];
  const rx = v["RX B/s"];
  const tx = v["TX B/s"];
  const uploads = points("TX B/s");
  const downloads = points("RX B/s");
  const diskHistory = points("Disk");
  const gib = (x?: number) => (x == null ? "—" : Number(x.toFixed(2)) + " GiB");
  function usage(key: "CPU" | "RAM") {
    const ram = key === "RAM";
    const total = ram ? v["RAM total bytes"] : undefined;
    const used = ram ? v["RAM used bytes"] : undefined;
    const temperature = n.Hardware?.cpu_details?.temperature_c;
    const speed = n.Hardware?.ram?.speed;
    const cores =
      n.Hardware?.cpu_details?.logical ??
      n.Hardware?.cpu_per_core_percent?.length;
    if (!hasHardware(n, ram ? "memory" : "cpu")) return;
    const values = points(key);
    return (
      <div className="flex h-full flex-col justify-between">
        <UsageReading
          expandable
          panel={ram ? "memory" : "cpu"}
          percent={v[key]}
          history={values}
          detail={
            !ram && cores
              ? cores + (cores === 1 ? " logical CPU" : " logical CPUs")
              : total != null
                ? formatBytes(total)
                : undefined
          }
          used={used != null ? formatBytes(used) : undefined}
        />
        {ram && !!speed?.rates_mts?.length && (
          <div className="mt-2 flex flex-wrap justify-between gap-1 text-xs text-muted-foreground">
            <span>{speedLabel(speed)}</span>
            <span className="tabular-nums">
              {speed.rates_mts.join(" / ")} MT/s
            </span>
          </div>
        )}
        {!ram && temperature != null && (
          <div className="mt-2 flex justify-between text-xs text-muted-foreground">
            <span>CPU temperature</span>
            <span className="tabular-nums">{temperature.toFixed(1)} °C</span>
          </div>
        )}
        <TrendStats values={values} period={period} />
      </div>
    );
  }
  return (
    <>
      {!tv && <h1 className="sr-only">{n.Name} · Live</h1>}
      {!live(n) && (
        <p role="status" className="mb-3 text-xs text-amber-400">
          {n.Status === "down" ? "Machine down" : "No current readings"} ·{" "}
          <Link
            href={base + "&tab=History"}
            className="underline underline-offset-4"
          >
            View history
          </Link>
        </p>
      )}
      <LiveLayout
        node={n}
        tv={tv}
        machine={
          <Link
            data-panel-trigger=""
            href={base + "&tab=Summary"}
            aria-label={"Details for " + n.Name}
          >
            <MachineStrip
              fields={[
                { label: "Type", value: displayID(n) },
                {
                  label: "Status",
                  value:
                    n.Status === "up"
                      ? "Online"
                      : n.Status === "down"
                        ? "Down"
                        : n.Status,
                },
                { label: "Uptime", value: uptimeLabel(n) },
                {
                  label:
                    sourceLabel(n) +
                    (n.State === "partial" ? " · partial" : " · sample"),
                  value: n.Updated
                    ? new Date(n.Updated * 1000).toLocaleString()
                    : "—",
                },
                {
                  label: "Docker",
                  value: containers
                    ? containers.length +
                      (containers.length === 1 ? " container" : " containers") +
                      (n.Docker.state === "partial" ? " · partial" : "")
                    : n.Docker.state === "not_reported"
                      ? "Not reported"
                      : n.Docker.state,
                },
              ]}
            >
              <PanelLabel panel="machine" className="mb-1">
                {primaryHere ? "Primary machine" : "Machine"}
              </PanelLabel>
              <div
                dir="auto"
                className="truncate text-base font-semibold"
                title={n.Name}
              >
                {machineName(n)}
              </div>
            </MachineStrip>
          </Link>
        }
        cpu={usage("CPU")}
        memory={usage("RAM")}
        network={
          rx != null || tx != null ? (
            <Link
              data-panel-trigger=""
              className="flex h-full flex-col"
              href={history(rx != null ? "RX B/s" : "TX B/s")}
            >
              <PanelLabel panel="network" className="mb-3">
                Network
              </PanelLabel>
              <TrafficReadings
                send={tx}
                recv={rx}
                sendHist={uploads}
                recvHist={downloads}
              />
              {(uploads.length > 1 || downloads.length > 1) && (
                <div className="mt-auto flex flex-wrap justify-between gap-1 border-t border-white/[0.06] pt-3 text-xs tabular-nums text-zinc-400">
                  <span>{period} peak</span>
                  <span className="text-green-500">
                    ↑{" "}
                    {uploads.length > 1 ? formatBps(Math.max(...uploads)) : "—"}
                  </span>
                  <span className="text-blue-400">
                    ↓{" "}
                    {downloads.length > 1
                      ? formatBps(Math.max(...downloads))
                      : "—"}
                  </span>
                </div>
              )}
            </Link>
          ) : undefined
        }
        disk={
          hasHardware(n, "disk") ? (
            <div className="flex h-full flex-col">
              <PanelLabel panel="disk" className="mb-3" />
              <div className="grid flex-1 content-start gap-4 @min-[48rem]:grid-cols-[1fr_2fr] @min-[48rem]:gap-8">
                <DiskUsage
                  name="Primary disk"
                  percent={v.Disk}
                  used={gib(v["Disk used GiB"])}
                  total={gib(v["Disk total GiB"])}
                />
                {diskHistory.length > 1 && (
                  <div className="min-w-0">
                    <Sparkline
                      data={diskHistory}
                      color={chartColors.blue}
                      height={44}
                      maxOverride={100}
                    />
                    <div className="mt-1 flex justify-between text-xs text-muted-foreground">
                      <span>{realtime ? "Last 60s" : "Last hour"}</span>
                      <span>Latest sample</span>
                    </div>
                  </div>
                )}
              </div>
              <DiskRates node={n} />
            </div>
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
            <ContainerList
              containers={containers}
              href={base + "&tab=Containers"}
            />
          ) : undefined
        }
        health={primaryHere ? <HealthPanel health={health} /> : undefined}
        ping={primaryHere ? <PingPanel /> : undefined}
        footer={<SystemHealthPanel score={healthScore(n, health)} />}
      />
    </>
  );
}
