"use client";
import { Inventory } from "@/components/fleet/FleetInventory";
import { HistoryChart, shortDate } from "@/components/dashboard/HistoryChart";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { useSearchParams } from "next/navigation";
import { memo, Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { TVMode } from "@/components/dashboard/TVMode";
import {
  MachineCards,
  BackendChecks,
} from "@/components/dashboard/MachineCards";
import {
  MachineProvider,
  useMachines,
} from "@/components/machines/MachineProvider";
import { MonitorShell } from "@/components/MonitorShell";
import { useData } from "@/hooks/useData";
import { refreshToken } from "@/lib/auth";
import { formatMetric } from "@/lib/chartData";

import { status, sourceLabel, uptimeLabel } from "@/components/machines/model";
type Point = {
  Time: number;
  Values: Record<string, { Avg: number; Min: number; Max: number }>;
};
const date = (t: number) => (t ? new Date(t * 1000).toLocaleString() : "—");
function Tabs({
  names,
  current,
  change,
}: {
  names: string[];
  current: string;
  change: (s: string) => void;
}) {
  return (
    <nav
      aria-label="Time range"
      className="monitor-tabs max-sm:w-full max-sm:[&>button]:flex-1"
    >
      {names.map((name) => (
        <Button
          variant="ghost"
          size="sm"
          key={name}
          aria-pressed={name === current}
          onClick={() => change(name)}
          className="text-xs px-2.5 pointer-coarse:min-h-11"
        >
          {name}
        </Button>
      ))}
    </nav>
  );
}
const History = memo(function History({ id }: { id: string }) {
  const params = useSearchParams();
  const [hours, setHours] = useState("24h"),
    [metric, select] = useState(params.get("metric") || "CPU");
  const { data, error } = useData<Point[]>(
    "/api/nodes/" +
      id +
      "/history?hours=" +
      (hours === "7d" ? 168 : parseInt(hours)),
    60000,
  );
  const keys = [...new Set(data?.flatMap((p) => Object.keys(p.Values)))];
  const points = data?.filter((p) => p.Values[metric]) ?? [];
  const peak = Math.max(0, ...points.map((p) => p.Values[metric].Max));
  const display = (v: number) => formatMetric(metric, v);
  const first = points[0],
    last = points.at(-1);
  const span = Math.max(60, (last?.Time ?? 0) - (first?.Time ?? 0));
  const slope =
    last && first
      ? (last.Values[metric].Avg - first.Values[metric].Avg) / span
      : 0;
  return (
    <Card className="p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Select value={metric} onValueChange={select}>
          <SelectTrigger aria-label="Metric" className="sm:w-52">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {[...new Set([metric, ...keys.filter(Boolean)])].map((k) => (
              <SelectItem key={k} value={k}>
                {k}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Tabs
          names={["1h", "6h", "24h", "7d"]}
          current={hours}
          change={setHours}
        />
      </div>
      {error ||
        (!last ? (
          <p
            role="status"
            className="text-sm text-muted-foreground wrap-anywhere"
          >
            {data === undefined
              ? "Loading history…"
              : `No ${metric} samples in the last ${hours}. Try another metric or time range.`}
          </p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-y-4 border-y py-4 tabular-nums sm:grid-cols-4">
              {(["Avg", "Min", "Max", "peak"] as const).map((k) => (
                <div
                  key={k}
                  className="px-3 first:pl-0 even:border-l sm:not-first:border-l max-sm:nth-[3]:pl-0"
                >
                  <div className="text-xs text-muted-foreground">
                    {k === "peak"
                      ? hours + " peak"
                      : "Latest " + k.toLowerCase()}
                  </div>
                  <div className="mt-1 text-lg font-semibold tracking-tight sm:text-2xl">
                    {display(k === "peak" ? peak : last.Values[metric][k])}
                  </div>
                </div>
              ))}
            </div>
            <HistoryChart
              metric={metric}
              points={points.map((p) => ({ x: p.Time, ...p.Values[metric] }))}
            />
            <div className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
              <span>{shortDate(first.Time)}</span>
              <span>Latest minute · {shortDate(last.Time)}</span>
            </div>
            {metric === "Disk" &&
              span >= 21600 &&
              points.length >= 300 &&
              slope > 0 && (
                <p>
                  Estimated time to full at this growth rate ·{" "}
                  {Math.max(
                    0,
                    (100 - last.Values[metric].Avg) / slope / 86400,
                  ).toFixed(1)}{" "}
                  days
                </p>
              )}
          </>
        ))}
    </Card>
  );
});
function Fleet() {
  const params = useSearchParams();
  const { machines, overview, primary, error, loading } = useMachines();
  useEffect(() => {
    void refreshToken();
  }, []);
  const requested = params.get("node");
  const local = overview?.configured === false;
  const id = local || requested === "local" ? primary : requested || primary;
  const node = machines.find((n) => n.ID === id);
  const requestedTab = params.get("tab") ?? "Live";
  const tab =
    local && ["Machines", "Containers", "Storage"].includes(requestedTab)
      ? "Live"
      : requestedTab;
  const all =
    (params.get("view") === "all" && (!local || tab === "Alerts")) || !node;
  const active = all
    ? tab === "Alerts"
      ? "Alerts"
      : "All machines"
    : tab === "Summary"
      ? "Details"
      : tab;
  if (loading)
    return (
      <p className="p-6 text-sm text-muted-foreground">Loading dashboard…</p>
    );
  if (params.get("tv") === "1" && id) return <TVMode key={id} initial={id} />;
  return (
    <MonitorShell
      id={id}
      active={active}
      status={
        !all && node
          ? status(node)
          : overview?.live_source === "stale" ||
              (overview?.error && !overview.live_last_success)
            ? "unavailable"
            : overview?.last_success || overview?.live_last_success
              ? "online"
              : undefined
      }
      updated={node?.Updated ? node.Updated * 1000 : undefined}
    >
      {(error || overview?.error) && (
        <p role="alert" className="mb-3 text-xs text-amber-400">
          {error || overview?.error} · Last success{" "}
          {date(overview?.last_success ?? 0)}
        </p>
      )}
      {overview?.live_error && (
        <p role="status" className="mb-3 text-xs text-amber-400">
          Live unavailable · {overview.live_error} ·{" "}
          {overview.live_source === "snapshot"
            ? "Using Snapshot"
            : "Waiting for readings"}
        </p>
      )}
      {all || !node ? (
        <div className="space-y-4">
          {!primary && overview?.configured && (
            <Card className="p-4 text-sm">
              <Link
                className="underline underline-offset-4"
                href="/settings#beszel"
              >
                Choose a primary machine in Settings
              </Link>
            </Card>
          )}
          {local && tab !== "Alerts" ? (
            <p className="text-sm text-muted-foreground">
              Waiting for local readings…
            </p>
          ) : (
            <Inventory tab={tab} key={tab} />
          )}
          {!primary && overview?.configured && <BackendChecks />}
        </div>
      ) : tab === "Containers" ? (
        <Inventory key={id} only={node} tab={tab} />
      ) : tab === "Live" ? (
        <MachineCards key={node.ID} machine={node} />
      ) : tab === "History" ? (
        <History key={id + params.get("metric")} id={node.ID} />
      ) : (
        <Card className="space-y-4 p-4 text-sm">
          <h1 className="monitor-heading">
            {node.Name} · {node.Kind}
          </h1>
          <p className="text-xs text-muted-foreground">
            {node.ID} · {node.Status || "Unknown"} · {node.State} ·{" "}
            {sourceLabel(node)} · {date(node.Updated)} ·
            {local ? "Local backend" : "Docker " + node.Docker.state}
          </p>
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div className="flex justify-between gap-2 border-b py-2 text-xs">
              <dt className="text-muted-foreground">Uptime</dt>
              <dd className="tabular-nums">{uptimeLabel(node)}</dd>
            </div>
            {Object.entries(node.Values).map(([k, v]) => (
              <div
                className="flex justify-between gap-3 border-b py-2 text-xs"
                key={k}
              >
                <dt className="text-muted-foreground wrap-anywhere">{k}</dt>
                <dd className="tabular-nums">{formatMetric(k, v)}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-muted-foreground">
            {local ? (
              "Local readings cover the system visible to the backend. In Docker, process, network and filesystem details reflect the container."
            ) : (
              <>
                {node.Status === "up" &&
                  node.UptimeSeconds == null &&
                  (node.State === "fresh" || node.State === "partial") &&
                  "Beszel did not report uptime for this machine. "}
                Open CPU, Memory or Disk on Live for details reported by Beszel.
                SMART, processes, ports, system services and Podman are
                unavailable.
              </>
            )}
          </p>
        </Card>
      )}
    </MonitorShell>
  );
}
export default function DashboardPage() {
  return (
    <Suspense>
      <MachineProvider>
        <Fleet />
      </MachineProvider>
    </Suspense>
  );
}
