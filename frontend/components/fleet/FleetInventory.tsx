"use client";
import { useState, type ReactNode } from "react";
import { DashboardLink } from "@/components/DashboardLink";
import {
  ArrowUpRight,
  Boxes,
  HardDrive,
  LayoutGrid,
  SlidersHorizontal,
  Table2,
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
import {
  machineKeywords,
  status,
  sourceLabel,
  uptimeLabel,
  type Machine,
} from "../machines/model";
import {
  alertsByMachine,
  coverage,
  problem,
  live,
  diskIssue,
  hottestSensor,
  usageColor,
} from "./inventory";
import { AlertList, MachineGrid } from "./MachineGrid";
import { TemperatureValue } from "../dashboard/CpuTemperature";
import { temperatureHost } from "../dashboard/hardware";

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
        indicatorClassName={usageColor(x)}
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
  const [view, setView] = useState<"cards" | "table">("cards");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const docker = tab === "Containers",
    storage = tab === "Storage",
    alerts = tab === "Alerts";
  const active = docker || storage || alerts ? tab : "Machines";
  const machineView = active === "Machines";
  const cards = machineView && view === "cards";
  const machineAlerts = alertsByMachine(overview?.alerts ?? [], machines);
  const filtered = kind !== "all" || state !== "all";
  const search = query.trim().toLowerCase();
  const source = only ? [only] : machines;
  const counts = coverage(source);
  const up = source.filter(live).length,
    down = source.filter((n) => n.Status === "down").length;
  const summary = [
    ["Online", up],
    ["Down", down],
    ["Stale / unavailable", source.length - down - up],
    ["Docker", counts.reporting ? counts.count : "—"],
  ] as const;
  const cols = docker
    ? ["Container", "Status", "Health", "CPU", "Memory", "RX", "TX", "Sample"]
    : storage
      ? ["Status", "Used", "Total", "Primary disk"]
      : [
          "Status",
          "Sample",
          "Uptime",
          "CPU",
          "RAM",
          "Disk",
          "RX",
          "TX",
          "CPU temp",
          "Hottest sensor",
        ];
  const visible: Machine[] = [];
  const rows: ReactNode[] = [];
  const missing: ReactNode[] = [];
  for (const n of source) {
    if (kind !== "all" && kind !== n.Kind) continue;
    const match = machineKeywords(n).join(" ").toLowerCase().includes(search);
    const name = (
      <DashboardLink
        href={"/dashboard?node=" + n.ID}
        className="inline-flex items-center gap-1 hover:underline"
      >
        {n.Name}
        <ArrowUpRight size={13} />
      </DashboardLink>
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
              ? status(n)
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
          c.status || "—",
          !c.health || c.health === "none" ? "—" : c.health,
          pct(c.cpu_percent),
          c.memory_mib == null ? "—" : c.memory_mib + " MiB",
          formatBps(c.network?.rx_bytes_per_second ?? NaN),
          formatBps(c.network?.tx_bytes_per_second ?? NaN),
          [n.Docker.source, n.Docker.state].filter(Boolean).join(" · "),
        ]);
      }
      continue;
    }
    const issue =
      !live(n) ||
      diskIssue(n) ||
      (!storage &&
        (machineAlerts.has(n.ID) || !!n.Docker.containers?.some(problem)));
    if (
      !match ||
      (state !== "all" && !(state === "Issues" && issue) && state !== status(n))
    )
      continue;
    if (cards) {
      visible.push(n);
      continue;
    }
    const v = n.Values;
    const hottest = hottestSensor(n);
    const temperature = n.Hardware?.cpu_details?.temperature_c;
    const gib = (key: string) =>
      v[key] == null ? "—" : v[key].toFixed(2) + " GiB";
    row(
      "",
      issue,
      storage
        ? [status(n), gib("Disk used GiB"), gib("Disk total GiB"), disk(n)]
        : [
            n.Status || "—",
            sourceLabel(n) + " · " + n.State,
            uptimeLabel(n),
            pct(v.CPU),
            pct(v.RAM),
            disk(n),
            formatBps(v["RX B/s"]),
            formatBps(v["TX B/s"]),
            temperature != null ? (
              <TemperatureValue
                key="temperature"
                value={temperature}
                host={temperatureHost(n)}
              />
            ) : (
              "—"
            ),
            hottest != null ? hottest + " °C" : "—",
          ],
    );
  }
  const results = cards ? visible.length : rows.length;
  const searchInput = (
    <Input
      type="search"
      aria-label="Search inventory"
      placeholder={
        docker
          ? "Search machines or containers…"
          : machineView
            ? "Filter…"
            : "Search machines…"
      }
      className={machineView ? "min-w-0 flex-1 sm:w-60" : "min-w-40 flex-1"}
      value={query}
      onChange={(e) => setQuery(e.target.value)}
    />
  );
  const filters = (
    <>
      {!only &&
        filter("All types", kind, ["Host", "VM", "LXC", "Linux"], setKind)}
      {filter(
        "All states",
        state,
        docker
          ? ["Issues", "Running", "healthy", "unhealthy", "none", "Unavailable"]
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
    </>
  );
  function reset() {
    setQuery("");
    setKind("all");
    setState("all");
  }
  return (
    <div className="space-y-4">
      {!only && overview?.configured && (
        <>
          {!machineView && (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {summary.map(([label, value]) => (
                <Card key={label} className="p-4">
                  <div className="text-xs text-zinc-400">{label}</div>
                  <div className="mt-1 text-2xl font-medium tabular-nums">
                    {value}
                  </div>
                </Card>
              ))}
            </div>
          )}
          <nav aria-label="Inventory" className="flex flex-wrap gap-1">
            {tabs.map(([t, Icon]) => (
              <Button
                key={t}
                asChild
                size="sm"
                className="max-sm:px-2 max-sm:text-xs"
                variant={active === t ? "secondary" : "ghost"}
              >
                <DashboardLink
                  aria-current={active === t ? "page" : undefined}
                  href={"/dashboard?view=all&tab=" + t}
                >
                  <Icon className="max-sm:hidden" />
                  {t}
                </DashboardLink>
              </Button>
            ))}
          </nav>
        </>
      )}
      {alerts ? (
        <Card className="space-y-2 p-4 text-sm">
          <AlertList alerts={overview?.alerts ?? []} />
        </Card>
      ) : (
        <Card className={machineView ? "space-y-4 p-3 sm:p-5" : "space-y-4"}>
          {machineView ? (
            <>
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="space-y-1.5">
                  <h1 className="text-2xl font-semibold tracking-tight">
                    All machines
                    <span
                      className="ml-2 text-sm font-normal tracking-normal text-muted-foreground"
                      role="status"
                    >
                      {filtered || search
                        ? `${results} of ${source.length}`
                        : source.length}
                      {filtered &&
                        !filtersOpen &&
                        ` · ${[kind, state].filter((v) => v !== "all").join(" · ")}`}
                    </span>
                  </h1>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                    {summary.map(([label, value]) => (
                      <span key={label}>
                        {label}{" "}
                        <span className="text-foreground tabular-nums">
                          {value}
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
                <div className="flex w-full items-center gap-2 sm:w-auto">
                  {searchInput}
                  <Button
                    size="icon"
                    variant={filtered ? "secondary" : "outline"}
                    aria-label="Filter machines"
                    title="Filter machines"
                    aria-expanded={filtersOpen}
                    onClick={() => setFiltersOpen(!filtersOpen)}
                  >
                    <SlidersHorizontal />
                  </Button>
                  <div
                    className="flex rounded-md border border-input p-0.5"
                    role="group"
                    aria-label="Machine view"
                  >
                    <Button
                      size="icon-sm"
                      variant={cards ? "secondary" : "ghost"}
                      aria-pressed={cards}
                      aria-label="Card view"
                      title="Card view"
                      onClick={() => setView("cards")}
                    >
                      <LayoutGrid />
                    </Button>
                    <Button
                      size="icon-sm"
                      variant={!cards ? "secondary" : "ghost"}
                      aria-pressed={!cards}
                      aria-label="Table view"
                      title="Table view"
                      onClick={() => setView("table")}
                    >
                      <Table2 />
                    </Button>
                  </div>
                </div>
              </div>
              {filtersOpen && (
                <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                  {filters}
                  <Button variant="ghost" size="sm" onClick={reset}>
                    Reset filters
                  </Button>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                {searchInput}
                {filters}
              </div>
              <div className="text-xs text-muted-foreground">
                {results} results ·{" "}
                {docker
                  ? `Docker reports from ${counts.reporting} of ${source.length} machines · Status and health from Snapshot`
                  : "Primary disk per machine · Host and guest capacities overlap"}
              </div>
            </>
          )}
          {cards ? (
            <MachineGrid machines={visible} alerts={machineAlerts} />
          ) : (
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
          )}
          {!results && (
            <div className="space-y-2 py-6 text-center text-sm text-muted-foreground">
              <p>
                {machineView
                  ? source.length
                    ? "No matching machines"
                    : "No machines reported"
                  : "No matching readings"}
              </p>
              {(filtered || search) && (
                <Button variant="outline" size="sm" onClick={reset}>
                  Clear filters
                </Button>
              )}
            </div>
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
