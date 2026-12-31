"use client";
import { Inventory } from "@/components/fleet/FleetInventory";
import { chartColors } from "@/lib/chartColors";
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
import { Suspense, useEffect, useState } from "react";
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
import { formatBytes } from "@/lib/format";

import { status, sourceLabel, uptimeLabel } from "@/components/machines/model";
type Point = {
  Time: number;
  Values: Record<string, { Avg: number; Min: number; Max: number }>;
};
const date = (t: number) => (t ? new Date(t * 1000).toLocaleString() : "—");
const shortDate = (seconds: number) =>
  new Date(seconds * 1000).toLocaleString("en-GB", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
const percent = (v?: number) => (v == null ? "—" : v.toFixed(1) + "%");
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
      aria-label="Sections"
      className="flex flex-wrap gap-2 border-y border-white/10 py-1.5"
    >
      {names.map((name) => (
        <Button
          variant="ghost"
          size="sm"
          key={name}
          aria-pressed={name === current}
          onClick={() => change(name)}
          className="text-xs aria-pressed:bg-secondary pointer-coarse:min-h-11"
        >
          {name}
        </Button>
      ))}
    </nav>
  );
}
function History({ id }: { id: string }) {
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
  const display = (v: number) =>
    ["CPU", "RAM", "Swap", "Disk"].includes(metric) ||
    metric.startsWith("Disk /")
      ? percent(v)
      : metric.endsWith(" bytes")
        ? formatBytes(Math.round(v))
        : metric.endsWith(" GiB")
          ? Number(v.toFixed(2)) + " GiB"
          : v.toLocaleString(undefined, { maximumFractionDigits: 2 });
  const max = Math.max(1, peak);
  const first = points[0],
    last = points.at(-1);
  const span = Math.max(60, (last?.Time ?? 0) - (first?.Time ?? 0));
  const slope =
    last && first
      ? (last.Values[metric].Avg - first.Values[metric].Avg) / span
      : 0;
  return (
    <Card className="p-4 space-y-4">
      <div className="flex flex-wrap justify-between gap-4">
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
            <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-zinc-400">
              <span>Latest minute · {shortDate(last.Time)}</span>
              {(["Avg", "Min", "Max"] as const).map((k) => (
                <span key={k}>
                  {k}{" "}
                  <strong className="font-medium text-zinc-100">
                    {display(last.Values[metric][k])}
                  </strong>
                </span>
              ))}
              <span className="sm:ml-auto">
                {hours} peak {display(peak)}
              </span>
            </div>
            <svg
              viewBox="0 0 900 180"
              preserveAspectRatio="none"
              className="w-full h-52"
              role="img"
              aria-label={metric + " trend"}
            >
              {[0, 45, 90, 135, 180].map((y) => (
                <path
                  key={y}
                  d={"M0 " + y + "H900"}
                  stroke={chartColors.grid}
                />
              ))}
              {(["Max", "Avg", "Min"] as const).map((key) => (
                <path
                  key={key}
                  d={points
                    .map(
                      (p, i) =>
                        (!i || p.Time - points[i - 1].Time > 90 ? "M" : "L") +
                        (((p.Time - first.Time) * 894) / span + 3) +
                        " " +
                        (176 - (p.Values[metric][key] * 170) / max),
                    )
                    .join(" ")}
                  stroke={key === "Avg" ? chartColors.blue : chartColors.muted}
                  strokeWidth={key === "Avg" ? 2 : 1}
                  fill="none"
                />
              ))}
            </svg>
            <div className="flex justify-between text-xs text-zinc-400">
              <span>{shortDate(first.Time)}</span>
              <span>{shortDate(last.Time)}</span>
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
}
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
          <h1>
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
                <dd className="tabular-nums">
                  {["CPU", "RAM", "Disk"].includes(k) || k.startsWith("Disk /")
                    ? percent(v)
                    : k.endsWith(" bytes")
                      ? formatBytes(v)
                      : v.toLocaleString()}
                </dd>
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
