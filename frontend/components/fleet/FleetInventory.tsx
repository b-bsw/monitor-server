"use client";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Boxes,
  HardDrive,
  Server,
  TriangleAlert,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatBps } from "@/lib/format";
import { useMachines } from "../machines/MachineProvider";
import { machineKeywords, status, type Machine } from "../machines/model";
import { coverage, problem, live, diskIssue } from "./inventory";

const tabs = [
  ["Machines", Server],
  ["Containers", Boxes],
  ["Storage", HardDrive],
  ["Alerts", TriangleAlert],
] as const;
function filter(
  label: string,
  value: string,
  items: string[],
  change: (v: string) => void,
) {
  return (
    <Select value={value} onValueChange={change}>
      <SelectTrigger aria-label={label} className="w-auto min-w-32">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">{label}</SelectItem>
        {items.map((x) => (
          <SelectItem key={x} value={x}>
            {x}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
const pct = (x: number | null) => (x == null ? "—" : x.toFixed(1) + "%");
function disk(n: Machine) {
  const x = n.Values.Disk;
  return x == null ? (
    "—"
  ) : (
    <div className="flex items-center gap-2 tabular-nums">
      <Progress
        aria-label="Disk usage"
        className="h-1 w-16"
        indicatorClassName={
          x > 90 ? "bg-red-400" : x > 75 ? "bg-yellow-400" : "bg-emerald-400"
        }
        value={Math.max(0, Math.min(100, x))}
      />
      {pct(x)}
    </div>
  );
}
export function Inventory({ tab, only }: { tab: string; only?: Machine }) {
  const { machines, overview } = useMachines();
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("all");
  const [state, setState] = useState("all");
  const docker = tab === "Containers",
    storage = tab === "Storage",
    alerts = tab === "Alerts";
  const active = docker || storage || alerts ? tab : "Machines";
  const source = only ? [only] : machines;
  const counts = coverage(source);
  const up = source.filter(live).length,
    down = source.filter((n) => n.Status === "down").length;
  const cols = docker
    ? ["Container", "Status", "Health", "CPU", "Memory", "RX", "TX", "Sample"]
    : storage
      ? ["Status", "Used", "Total", "Primary disk"]
      : [
          "Status",
          "Sample",
          "CPU",
          "RAM",
          "Disk",
          "RX",
          "TX",
          "Hottest sensor",
        ];
  const rows: ReactNode[] = [];
  const missing: ReactNode[] = [];
  for (const n of source) {
    if (kind !== "all" && kind !== n.Kind) continue;
    const search = query.trim().toLowerCase();
    const match = machineKeywords(n).join(" ").toLowerCase().includes(search);
    const name = (
      <Link
        href={"/dashboard?node=" + n.ID}
        className="inline-flex items-center gap-1 hover:underline"
      >
        {n.Name}
        <ArrowUpRight size={13} />
      </Link>
    );
    const unavailable = docker
      ? n.Docker.containers == null
      : storage &&
        n.Values.Disk == null &&
        n.Values["Disk total GiB"] == null &&
        n.Values["Disk used GiB"] == null;
    if (unavailable) {
      if (
        match &&
        (["all", "Unavailable"].includes(state) ||
          (!docker && state === status(n)))
      )
        missing.push(
          <li key={n.ID}>
            {name} ·{" "}
            {n.Status !== "up"
              ? n.Status
              : docker
                ? n.Docker.state
                : live(n)
                  ? "Disk not reported"
                  : n.State}
          </li>,
        );
      continue;
    }
    function row(key: string, issue: boolean, cells: ReactNode[]) {
      rows.push(
        <TableRow key={n.ID + "/" + key}>
          <TableCell>{name}</TableCell>
          <TableCell className="text-zinc-400">{n.Kind}</TableCell>
          {cells.map((v, i) => (
            <TableCell
              key={i}
              className={
                issue && i === (docker ? 1 : 0) ? "text-amber-400" : ""
              }
            >
              {v}
            </TableCell>
          ))}
        </TableRow>,
      );
    }
    if (docker) {
      for (const c of n.Docker.containers ?? []) {
        if (
          !match &&
          ![c.name, c.status, c.health].join(" ").toLowerCase().includes(search)
        )
          continue;
        if (
          state !== "all" &&
          !(state === "Issues" && problem(c)) &&
          !(
            state === "Running" &&
            /^up\b|^running\b/i.test(c.status) &&
            !/paused/i.test(c.status)
          ) &&
          state !== c.health
        )
          continue;
        row(c.name, problem(c), [
          c.name,
          c.status,
          c.health === "none" ? "—" : c.health,
          pct(c.cpu_percent),
          c.memory_mib == null ? "—" : c.memory_mib + " MiB",
          formatBps(c.network?.rx_bytes_per_second ?? NaN),
          formatBps(c.network?.tx_bytes_per_second ?? NaN),
          n.Docker.state,
        ]);
      }
      continue;
    }
    const issue =
      !live(n) ||
      diskIssue(n) ||
      (!storage && !!n.Docker.containers?.some(problem));
    if (
      !match ||
      (state !== "all" && !(state === "Issues" && issue) && state !== status(n))
    )
      continue;
    const v = n.Values,
      temps = Object.values(n.Temperatures ?? {}).filter(
        (t): t is number => t != null,
      );
    const gib = (key: string) =>
      v[key] == null ? "—" : v[key].toFixed(2) + " GiB";
    row(
      "",
      issue,
      storage
        ? [status(n), gib("Disk used GiB"), gib("Disk total GiB"), disk(n)]
        : [
            n.Status,
            n.State,
            pct(v.CPU),
            pct(v.RAM),
            disk(n),
            formatBps(v["RX B/s"]),
            formatBps(v["TX B/s"]),
            temps.length ? Math.max(...temps) + " °C" : "—",
          ],
    );
  }
  return (
    <div className="space-y-4">
      {!only && overview?.configured && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {[
              ["Online", up],
              ["Down", down],
              ["Stale / unavailable", machines.length - down - up],
              ["Docker", counts.reporting ? counts.count : "—"],
            ].map(([label, value]) => (
              <Card key={label} className="p-4">
                <div className="text-xs text-zinc-400">{label}</div>
                <div className="mt-1 text-2xl font-medium tabular-nums">
                  {value}
                </div>
              </Card>
            ))}
          </div>
          <nav className="flex flex-wrap gap-1">
            {tabs.map(([t, Icon]) => (
              <Button
                key={t}
                asChild
                size="sm"
                variant={active === t ? "secondary" : "ghost"}
              >
                <Link
                  aria-current={active === t ? "page" : undefined}
                  href={"/dashboard?view=all&tab=" + t}
                >
                  <Icon />
                  {t}
                </Link>
              </Button>
            ))}
          </nav>
        </>
      )}
      {alerts ? (
        <Card className="space-y-2 p-4 text-sm">
          {overview?.alerts.length
            ? overview.alerts.map((a) => (
                <p key={a.Key} className="text-amber-400">
                  {a.Label}{" "}
                  {!a.Flag && (
                    <>
                      · {pct(a.Value)} / {pct(a.Threshold)}
                    </>
                  )}
                </p>
              ))
            : "No active alerts"}
        </Card>
      ) : (
        <Card className="min-w-0 space-y-4 p-4">
          <div className="flex flex-wrap gap-2">
            <Input
              aria-label="Search inventory"
              placeholder={
                docker ? "Search machines or containers…" : "Search machines…"
              }
              className="min-w-40 flex-1"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {!only &&
              filter(
                "All types",
                kind,
                ["Host", "VM", "LXC", "Linux"],
                setKind,
              )}
            {filter(
              "All states",
              state,
              docker
                ? [
                    "Issues",
                    "Running",
                    "healthy",
                    "unhealthy",
                    "none",
                    "Unavailable",
                  ]
                : [
                    "Issues",
                    "online",
                    "down",
                    "partial",
                    "stale",
                    "missing",
                    ...(storage ? ["Unavailable"] : []),
                  ],
              setState,
            )}
          </div>
          <div className="text-xs text-muted-foreground">
            {rows.length} results ·{" "}
            {docker
              ? `Docker reports from ${counts.reporting} of ${source.length} machines`
              : storage
                ? "Primary disk per machine · Host and guest capacities overlap"
                : "Latest Beszel snapshot"}
          </div>
          <Table className="whitespace-nowrap text-xs tabular-nums">
            <TableHeader>
              <TableRow>
                {["Machine", "Type", ...cols].map((c) => (
                  <TableHead key={c}>{c}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>{rows}</TableBody>
          </Table>
          {!rows.length && (
            <p className="text-center text-sm text-muted-foreground">
              No matching readings
            </p>
          )}
          {!!missing.length && (
            <div className="border-t pt-4 text-xs text-zinc-400">
              <h3 className="mb-2">Unavailable · {missing.length}</h3>
              <ul className="grid gap-2 sm:grid-cols-2">{missing}</ul>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
