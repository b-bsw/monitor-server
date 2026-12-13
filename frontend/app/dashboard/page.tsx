"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { LocalDashboard } from "@/components/dashboard/LocalDashboard";
import { MachineCards } from "@/components/dashboard/MachineCards";
import { Header } from "@/components/Header";
import { getWsUrl } from "@/hooks/useMetrics";
import { apiFetch, refreshToken, getToken } from "@/lib/auth";
import { formatBytes } from "@/lib/format";
import {
  ChevronRight,
  Search,
  Server,
  Activity,
  TriangleAlert,
  Boxes,
} from "lucide-react";

type Row = Record<string, unknown>;
type Machine = {
  ID: string;
  Name: string;
  Kind: string;
  Status: string;
  Agent: string;
  Parent: string;
  Cluster: string;
  Updated: number;
  Seen: number;
  Values: Record<string, number>;
  Resource?: Row;
  Report?: Row & { Extra?: Row; Errors?: Row };
};
type Overview = {
  nodes: Machine[];
  clusters: Record<string, { Storage: Row[]; Details: Row; Error: string }>;
  alerts: Row[];
  error: string;
};
type Point = {
  Time: number;
  Values: Record<string, { Avg: number; Min: number; Max: number }>;
};
const panel = "border border-white/10 rounded-xl bg-zinc-950/80";
const chip =
  "cursor-pointer rounded-lg px-3 py-2 text-xs whitespace-nowrap text-zinc-400 hover:bg-white/10 hover:text-white aria-pressed:bg-white/10 aria-pressed:text-white";
const input =
  "rounded-lg border border-white/10 bg-zinc-950 px-3 py-2 text-sm max-w-full";
const online = (n: Machine) => ["online", "running"].includes(n.Status);
const date = (t: number) => (t ? new Date(t * 1000).toLocaleString() : "—");
const percent = (v?: number) => (v == null ? "—" : v.toFixed(1) + "%");
function useData<T>(path: string, ms = 5000) {
  const [state, set] = useState<{ path: string; data?: T; error?: string }>({
    path: "",
  });
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const data = await apiFetch<T>(path, { signal: controller.signal });
        if (!controller.signal.aborted) set({ path, data });
      } catch (e) {
        if (!controller.signal.aborted) set({ path, error: String(e) });
      }
      if (!controller.signal.aborted) timer = setTimeout(poll, ms);
    }
    let socket: WebSocket | undefined;
    const token = getToken();
    const view =
      path === "/api/overview"
        ? "overview"
        : /^\/api\/nodes\/[^/]+$/.test(path)
          ? "node"
          : "";
    poll();
    if (token && view) {
      try {
        socket = new WebSocket(
          getWsUrl(token) + "&view=" + view + "&id=" + path.split("/").pop(),
        );
        socket.onmessage = (event) => {
          const msg = JSON.parse(event.data);
          if (!controller.signal.aborted && msg.type === view) {
            set({ path, data: msg.data });
            clearTimeout(timer);
            timer = setTimeout(poll, 15000);
          }
        };
      } catch {
        /* Keep HTTP polling when a proxy does not allow WebSocket. */
      }
    }
    return () => {
      controller.abort();
      socket?.close();
      clearTimeout(timer);
    };
  }, [path, ms]);
  return state.path === path ? state : { path };
}
function cell(k: string, v: unknown): string {
  if (v == null) return "—";
  if (typeof v === "number") {
    if (["First", "Last", "starttime", "endtime", "created"].includes(k))
      return date(v);
    if (
      /^(MaxMem|Mem|Disk|MaxDisk|DiskRead|DiskWrite|NetIn|NetOut|total|used|free|mem_rss|size|.* bytes)$/i.test(
        k,
      )
    )
      return formatBytes(v);
    return v.toLocaleString(undefined, { maximumFractionDigits: 2 });
  }
  if (typeof v === "object") return JSON.stringify(v, null, 2);
  return String(v);
}
function Table({
  title,
  value,
  query = "",
}: {
  title: string;
  value: unknown;
  query?: string;
}) {
  const [limit, more] = useState(50);
  const items = Array.isArray(value)
    ? value
    : value && typeof value === "object"
      ? Object.entries(value).map(([Field, Value]) => ({ Field, Value }))
      : value != null
        ? [{ Value: value }]
        : [];
  const rows: Row[] = items
    .map((v) => (v && typeof v === "object" ? v : { Value: v }))
    .filter(
      (v) =>
        !query || JSON.stringify(v).toLowerCase().includes(query.toLowerCase()),
    );
  const keys = [
    ...new Set(rows.slice(0, limit).flatMap((v) => Object.keys(v))),
  ];
  return (
    <section className={panel + " overflow-hidden min-w-0"}>
      <h3 className="px-4 py-3 text-sm font-medium">
        {title}{" "}
        <span className="ml-2 text-xs text-zinc-500">{rows.length}</span>
      </h3>
      {rows.length ? (
        <div className="overflow-auto max-h-[55vh]">
          <table className="text-left w-full text-xs">
            <thead className="sticky top-0 bg-zinc-900 text-zinc-400">
              <tr>
                {keys.map((k) => (
                  <th className="p-3 whitespace-nowrap font-normal" key={k}>
                    {k.replaceAll("_", " ")}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, limit).map((r, i) => (
                <tr
                  key={i}
                  className="border-t border-white/5 hover:bg-white/5"
                >
                  {keys.map((k) => (
                    <td
                      key={k}
                      className="p-3 max-w-lg whitespace-pre-wrap break-words align-top font-mono text-zinc-300"
                    >
                      {typeof r[k] === "object" && r[k] != null ? (
                        <details>
                          <summary className="cursor-pointer text-teal-300">
                            Details
                          </summary>
                          {cell(k, r[k])}
                        </details>
                      ) : (
                        cell(k, r[k])
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length > limit && (
            <button className={chip} onClick={() => more(limit + 100)}>
              Show more
            </button>
          )}
        </div>
      ) : (
        <p className="px-4 pb-4 text-zinc-500 text-sm">No matching data</p>
      )}
    </section>
  );
}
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
    <nav className="flex flex-wrap gap-1">
      {names.map((name) => (
        <button
          key={name}
          aria-pressed={name === current}
          onClick={() => change(name)}
          className={chip}
        >
          {name}
        </button>
      ))}
    </nav>
  );
}
function Meter({ v }: { v?: number }) {
  return (
    <div className="tabular-nums text-xs">
      {percent(v)}
      <div className="mt-1 rounded-full bg-zinc-800 h-1">
        <div
          className={
            "h-full rounded-full " +
            ((v ?? 0) > 90 ? "bg-amber-400" : "bg-teal-400")
          }
          style={{ width: Math.min(100, v ?? 0) + "%" }}
        />
      </div>
    </div>
  );
}
function History({ id }: { id: string }) {
  const [hours, setHours] = useState("24h"),
    [metric, select] = useState("CPU");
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
  const max = Math.max(1, peak);
  const first = points[0],
    last = points.at(-1);
  const span = Math.max(60, (last?.Time ?? 0) - (first?.Time ?? 0));
  const slope =
    last && first
      ? (last.Values[metric].Avg - first.Values[metric].Avg) / span
      : 0;
  return (
    <div className={panel + " p-5 space-y-4"}>
      <div className="flex flex-wrap justify-between gap-3">
        <select
          aria-label="Metric"
          className={input}
          value={metric}
          onChange={(e) => select(e.target.value)}
        >
          {[...new Set([metric, ...keys])].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        <Tabs
          names={["1h", "6h", "24h", "7d"]}
          current={hours}
          change={setHours}
        />
      </div>
      {error ||
        (!last ? (
          "Waiting for samples"
        ) : (
          <>
            <p className="text-sm text-zinc-300">
              Latest minute · Avg {last.Values[metric].Avg.toFixed(2)} · Min{" "}
              {last.Values[metric].Min.toFixed(2)} · Max{" "}
              {last.Values[metric].Max.toFixed(2)}
            </p>
            <svg
              viewBox="0 0 900 180"
              preserveAspectRatio="none"
              className="w-full h-52 bg-zinc-900/50"
              role="img"
              aria-label={metric + " trend"}
            >
              {[0, 45, 90, 135, 180].map((y) => (
                <path key={y} d={"M0 " + y + "H900"} stroke="#27272a" />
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
                  stroke={key === "Avg" ? "#2dd4bf" : "#52525b"}
                  strokeWidth={key === "Avg" ? 2 : 1}
                  fill="none"
                />
              ))}
            </svg>
            <div className="flex justify-between text-xs text-zinc-400">
              <span>{date(first.Time)}</span>
              <span>Peak {peak.toFixed(2)}</span>
              <span>{date(last.Time)}</span>
            </div>
            {metric.startsWith("Disk ") &&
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
    </div>
  );
}
function Archive({ id, query }: { id: string; query: string }) {
  const [page, set] = useState(0);
  const { data, error } = useData<Row[]>(
    "/api/nodes/" +
      id +
      "/connections?page=" +
      page +
      "&q=" +
      encodeURIComponent(query),
    15000,
  );
  return (
    <>
      {error}
      <Table title="Last 24 hours" value={data} />
      <button disabled={!page} className={chip} onClick={() => set(page - 1)}>
        Previous
      </button>
      {page + 1}
      <button
        className={chip}
        disabled={data?.length !== 100}
        onClick={() => set(page + 1)}
      >
        Next
      </button>
    </>
  );
}
function Detail({ id }: { id: string }) {
  const initial = useSearchParams().get("tab") ?? "";
  const [tab, set] = useState(
      [
        "Ports",
        "Services",
        "Containers",
        "Disks",
        "History",
        "Processes",
        "Network",
      ].includes(initial)
        ? initial
        : "Summary",
    ),
    [query, search] = useState("");
  const { data: n, error } = useData<Machine>("/api/nodes/" + id);
  if (!n) return <p>{error || "Loading…"}</p>;
  const r = n.Report,
    x = r?.Extra;
  const groups: Record<string, Row> = {
    Summary: {
      Proxmox: n.Resource,
      "Current metrics": n.Values,
      Host: r?.Host,
      Uptime: r?.Uptime,
      "Collection status": r?.Errors,
    },
    CPU: {
      CPU: r?.Errors?.cpu ? null : r?.CPU,
      Load: r?.Load,
      Temperature: (r?.Temperature as Row)?.available
        ? r?.Temperature
        : "Unavailable",
      Core: Array.isArray(x?.cores)
        ? x.cores.map((Usage, index) => ({ Core: index, Usage }))
        : null,
      Times: x?.["cpu times"],
      MHz: x?.MHz,
    },
    Memory: {
      RAM: r?.Errors?.ram ? null : r?.RAM,
      Swap: r?.Swap,
      Available: x?.["available bytes"],
      Pressure: x?.["memory pressure"],
    },
    Disks: {
      Filesystems: r?.Disks,
      Devices: (x?.devices as Row)?.blockdevices,
      "Block IO": x?.["block IO"],
    },
    Network: {
      Traffic: x?.network,
      Interfaces: x?.interfaces,
      Links: x?.links,
    },
    Ports: {
      Listeners: r?.Ports,
      Connections: r?.Connections,
      Containers: r?.Containers,
    },
    Processes: { Processes: r?.Processes, IO: x?.["process IO"] },
    Containers: {
      Docker: r?.Containers,
      Podman: x?.podman,
      Stats: x?.["container stats"],
      "Podman stats": x?.["podman stats"],
    },
    Services: {
      Services: r?.Services,
      Restarts: x?.["service restarts"],
      Checks: r?.Checks,
    },
    Diagnostics: x ?? {},
  };
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap justify-between items-center">
        <div>
          <h1 className="text-2xl font-semibold">{n.Name || id}</h1>
          <p className="text-sm text-zinc-400">
            {id} · {n.Status} · {date(n.Updated)}{" "}
            {n.Agent && " · Agent " + n.Agent}
          </p>
        </div>
        {id === "local" && (
          <Link href="/dashboard" className={chip}>
            Open live dashboard ↗
          </Link>
        )}
      </div>
      <div className="grid grid-cols-2 gap-4">
        {["CPU", "RAM"].map((k) => (
          <div key={k} className={panel + " p-4"}>
            {k}
            <Meter v={n.Values[k]} />
          </div>
        ))}
      </div>
      {!r && (
        <p className="text-amber-300 text-sm">
          No current agent data. Available inventory and history are shown.
        </p>
      )}
      <Tabs
        names={[
          ...Object.keys(groups).filter(
            (k) =>
              k === "Summary" ||
              Object.values(groups[k]).some((v) => v != null),
          ),
          ...(n.Agent ? ["Connections · 24h"] : []),
          "History",
        ]}
        current={tab}
        change={(t) => {
          set(t);
          search("");
        }}
      />
      {tab === "History" ? (
        <History id={id} />
      ) : (
        <>
          <input
            className={input}
            placeholder="Filter details…"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          {tab === "Connections · 24h" ? (
            <Archive key={query} id={id} query={query} />
          ) : (
            Object.entries(groups[tab] ?? {}).map(([k, v]) =>
              v != null ? (
                <Table key={k} title={k} query={query} value={v} />
              ) : null,
            )
          )}
        </>
      )}
    </div>
  );
}

function OverviewPage({ data }: { data: Overview }) {
  const initial = useSearchParams().get("tab");
  const [tab, set] = useState(initial === "Alerts" ? "Alerts" : "Machines"),
    [query, search] = useState(""),
    [kind, filter] = useState("All");
  const nodes = data.nodes,
    up = nodes.filter(online).length,
    guests = nodes.filter((n) => ["lxc", "qemu"].includes(n.Kind)).length;
  const byTab: Record<string, string> = {
    Containers: "Containers",
    "Network & ports": "Ports",
    Services: "Failed services",
  };
  const visible = nodes.filter(
    (n) =>
      (kind === "All" || n.Kind === kind) &&
      (!byTab[tab] || n.Values[byTab[tab]] != null) &&
      [n.ID, n.Name, n.Status, n.Parent]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const [sort, order] = useState("Name");
  visible.sort((a, b) =>
    sort === "Name"
      ? a.ID.localeCompare(b.ID)
      : (b.Values[sort] ?? -1) - (a.Values[sort] ?? -1),
  );
  const clusters = Object.entries(data.clusters);
  const hosts = nodes.filter(
    (n) => online(n) && ["node", "linux"].includes(n.Kind),
  );
  const average = (key: string) => {
    const values = hosts.map((n) => n.Values[key]).filter((v) => v != null);
    return values.length
      ? percent(values.reduce((a, b) => a + b, 0) / values.length)
      : "—";
  };
  const failed = nodes.reduce(
    (sum, n) => sum + (n.Values["Failed services"] ?? 0),
    0,
  );
  const offline = nodes.filter(
    (n) => n.Status === "offline" || n.Status === "stopped",
  ).length;
  const stale = nodes.filter((n) => n.Status === "stale").length;

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-end">
        <div>
          <p className="text-xs text-teal-400 mb-2 uppercase tracking-widest">
            Infrastructure
          </p>
          <h1 className="text-3xl font-medium">Overview</h1>
        </div>
        <Link className={chip} href="/dashboard">
          Local live view ↗
        </Link>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: "Machines", v: nodes.length, Icon: Server },
          { label: "Online", v: up, Icon: Activity },
          clusters.length
            ? { label: "VMs & LXC", v: guests, Icon: Boxes }
            : {
                label: "Filesystems",
                v: nodes.reduce(
                  (count, n) =>
                    count +
                    Object.keys(n.Values).filter((k) => k.startsWith("Disk "))
                      .length,
                  0,
                ),
                Icon: Boxes,
              },
          { label: "Alerts", v: data.alerts.length, Icon: TriangleAlert },
        ].map(({ label, v, Icon }) => (
          <div key={label} className={panel + " p-4"}>
            <div className="text-xs text-zinc-400 flex justify-between">
              {label}
              <Icon size={16} />
            </div>
            <p className="text-3xl mt-2 tabular-nums">{v}</p>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-zinc-400">
        <span>{offline} offline or stopped</span>
        <span>{stale} stale</span>
        <span>{failed} failed services reported</span>
        {hosts.length > 0 && (
          <span>
            Host averages · CPU {average("CPU")} · RAM {average("RAM")}
          </span>
        )}
      </div>
      {data.error && <p className="text-rose-400">{data.error}</p>}
      {clusters.map(
        ([k, c]) =>
          c.Error && (
            <p className="text-amber-400" key={k}>
              {k} · {c.Error}
            </p>
          ),
      )}
      <Tabs
        names={[
          "Machines",
          ...(clusters.length ? ["Clusters"] : []),
          "Storage",
          "Containers",
          "Network & ports",
          "Services",
          ...(clusters.length ? ["Backups"] : []),
          "Alerts",
        ]}
        current={tab}
        change={set}
      />
      {tab === "Machines" || byTab[tab] ? (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-zinc-400">
              <Search size={16} />
              <input
                type="search"
                value={query}
                onChange={(e) => search(e.target.value)}
                placeholder="Search machines…"
                className={input}
              />
            </label>
            <select
              aria-label="Machine type"
              className={input}
              value={kind}
              onChange={(e) => filter(e.target.value)}
            >
              {["All", ...new Set(nodes.map((n) => n.Kind))].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
            <select
              aria-label="Sort by"
              className={input + " ml-auto"}
              value={sort}
              onChange={(e) => order(e.target.value)}
            >
              {["Name", "CPU", "RAM"].map((k) => (
                <option key={k} value={k}>
                  Sort by {k}
                </option>
              ))}
            </select>
          </div>
          <div className={panel + " divide-y divide-white/5"}>
            {!visible.length && (
              <p className="p-5 text-sm text-zinc-400">No machines found</p>
            )}
            {visible.map((n) => (
              <Link
                key={n.ID}
                href={
                  "?node=" +
                  encodeURIComponent(n.ID) +
                  "&tab=" +
                  (tab === "Network & ports"
                    ? "Ports"
                    : byTab[tab]
                      ? tab
                      : "Live")
                }
                className="grid grid-cols-[1fr_auto] md:grid-cols-[2fr_1fr_1fr_1fr_auto] items-center gap-4 p-4 hover:bg-white/5"
              >
                <div className="min-w-0">
                  <p className="font-medium truncate">{n.Name || n.ID}</p>
                  {byTab[tab] && (
                    <p className="text-teal-400 text-xs">
                      {n.Values[byTab[tab]]} {byTab[tab].toLowerCase()}
                    </p>
                  )}
                  <p className="text-xs text-zinc-400 truncate mt-1">
                    {n.ID}
                    {n.Parent && n.Kind !== "node" && " · " + n.Parent}
                  </p>
                </div>
                <div className="text-xs">
                  <span
                    className={online(n) ? "text-teal-400" : "text-amber-400"}
                  >
                    {n.Status}
                  </span>
                  <p className="mt-1 text-zinc-500">
                    {n.Agent ? "Agent " + n.Agent : n.Kind}
                  </p>
                </div>
                {["CPU", "RAM"].map((k) => (
                  <div key={k}>
                    <span className="text-zinc-500 text-xs">{k}</span>
                    <Meter v={n.Values[k]} />
                  </div>
                ))}
                <ChevronRight
                  className="hidden md:block text-zinc-500"
                  size={16}
                />
              </Link>
            ))}
          </div>
        </>
      ) : tab === "Alerts" ? (
        <Table title="Current conditions" value={data.alerts} />
      ) : tab === "Storage" ? (
        <>
          {nodes.map((n) => {
            const disks = Object.entries(n.Values).filter(([key]) =>
              key.startsWith("Disk "),
            );
            if (!disks.length) return null;
            return (
              <Link
                href={"?node=" + encodeURIComponent(n.ID) + "&tab=Disks"}
                key={n.ID}
                className={panel + " block p-4 hover:border-teal-400/40"}
              >
                <h3 className="text-sm font-medium">
                  {n.Name || n.ID} · {n.ID}
                </h3>
                {disks.map(([key, v]) => (
                  <div
                    key={key}
                    className="mt-3 grid grid-cols-2 gap-3 text-xs"
                  >
                    <span className="break-all">{key.slice(5)}</span>
                    <Meter v={v} />
                  </div>
                ))}
              </Link>
            );
          })}
          {clusters.map(([k, c]) => (
            <Table key={k} title={k + " · Proxmox storage"} value={c.Storage} />
          ))}
          {!clusters.length &&
            !nodes.some((n) =>
              Object.keys(n.Values).some((k) => k.startsWith("Disk ")),
            ) && <p>No filesystem data available</p>}
        </>
      ) : clusters.length ? (
        clusters.map(([k, c]) => (
          <div className="space-y-4" key={k}>
            <h2>{k}</h2>
            {Object.entries(c.Details ?? {})
              .filter(([key]) => tab === "Clusters" || /backup|tasks/.test(key))
              .map(([key, value]) => (
                <Table key={key} title={key} value={value} />
              ))}
          </div>
        ))
      ) : (
        <p className="text-zinc-400">No Proxmox clusters configured</p>
      )}
    </div>
  );
}

function MachineBar({ id }: { id: string }) {
  const router = useRouter();
  const { data: nodes, error } = useData<Machine[]>("/api/nodes", 15000);
  const current = nodes?.find((n) => n.ID === id);
  const local = nodes?.find((n) => n.ID === "local");
  const links = [
    "Summary",
    "History",
    ...(current?.Values.Ports != null ? ["Ports"] : []),
    ...(current?.Values.Containers != null ? ["Containers"] : []),
  ];
  return (
    <nav
      aria-label="Machines"
      className="shrink-0 w-full max-w-5xl mx-auto px-4 pt-3 flex flex-wrap gap-x-4 gap-y-2 items-center text-xs text-zinc-400"
    >
      <select
        aria-label="Select machine"
        value={id}
        className="max-w-full sm:max-w-xs truncate rounded-md bg-black border border-white/10 px-2 py-1.5 text-zinc-200"
        onChange={(e) =>
          router.push(
            e.target.value === "local"
              ? "/dashboard"
              : "/dashboard?node=" + encodeURIComponent(e.target.value),
          )
        }
      >
        <option value="local">
          Local{local?.Name ? " · " + local.Name : ""}
        </option>
        {!current && id !== "local" && <option value={id}>{id}</option>}
        {nodes
          ?.filter((n) => n.ID !== "local")
          .map((n) => (
            <option value={n.ID} key={n.ID}>
              {n.Name} · {n.ID} · {n.Status}
            </option>
          ))}
      </select>
      <Link className="hover:text-white" href="/dashboard?view=all">
        All machines{nodes?.length ? " (" + nodes.length + ")" : ""}
      </Link>
      {links.map((t) => (
        <Link
          className="hover:text-white"
          key={t}
          href={"/dashboard?node=" + id + "&tab=" + t}
        >
          {t === "Summary" ? "Details" : t}
        </Link>
      ))}
      <Link
        className="hover:text-white sm:ml-auto"
        href="/dashboard?view=all&tab=Alerts"
      >
        Alerts
      </Link>
      {error && <span className="text-amber-400">Inventory unavailable</span>}
    </nav>
  );
}
function RemoteLive({ id }: { id: string }) {
  const { data: n, error } = useData<Machine>("/api/nodes/" + id);
  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-black text-zinc-100">
      <Header connected={!!n && online(n)} />
      <MachineBar id={id} />
      <main className="min-h-0 flex-1 overflow-y-auto scrollbar-hide">
        {n ? (
          <MachineCards machine={n} />
        ) : (
          <p className="mx-auto max-w-5xl p-4 text-sm">{error || "Loading…"}</p>
        )}
      </main>
    </div>
  );
}
function Fleet() {
  const params = useSearchParams();
  const requested = params.get("node");
  const id =
    requested && /^[a-zA-Z0-9_-]+(\.[a-zA-Z0-9_-]+)*$/.test(requested)
      ? requested
      : "local";
  const all = params.get("view") === "all";
  const detail = !!params.get("tab") && params.get("tab") !== "Live";
  const { data, error } = useData<Overview>(all ? "/api/overview" : "");
  const local = !all && !detail && id === "local";
  useEffect(() => {
    if (!local) refreshToken();
  }, [local]);
  if (local) return <LocalDashboard toolbar={<MachineBar id="local" />} />;
  if (!all && !detail) return <RemoteLive key={id} id={id} />;
  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-black text-zinc-100">
      <Header />
      <main key={all ? "all" : id} className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-5xl px-4 py-4">
          <div className="flex gap-4 text-xs text-zinc-400 mb-4">
            <Link
              className="hover:text-white"
              href={
                all || id === "local" ? "/dashboard" : "/dashboard?node=" + id
              }
            >
              ← Live dashboard
            </Link>
            {!all && (
              <Link className="hover:text-white" href="/dashboard?view=all">
                All machines
              </Link>
            )}
          </div>
          {all ? (
            data ? (
              <OverviewPage key={params.get("tab")} data={data} />
            ) : (
              <p>{error || "Loading…"}</p>
            )
          ) : (
            <Detail key={id + params.get("tab")} id={id} />
          )}
        </div>
      </main>
    </div>
  );
}
export default function DashboardPage() {
  return (
    <Suspense>
      <Fleet />
    </Suspense>
  );
}
