"use client";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useMonitorNavigation } from "@/hooks/useMonitorNavigation";
import { ArrowUpRight, Search, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  displayID,
  kindLabel,
  machineName,
  type Machine,
} from "../machines/model";
import {
  coverage,
  hostKey,
  initialFilters,
  labels,
  type Filters,
} from "./inventory";

export function MachineLink({
  n,
  source,
  tab,
}: {
  n: Machine;
  source?: string;
  tab: string;
}) {
  const navigate = useMonitorNavigation();
  const href =
    "/dashboard?node=" + encodeURIComponent(source || n.ID) + "&tab=" + tab;
  return (
    <Link
      className="block group hover:text-white"
      href={href}
      onNavigate={(event) => {
        event.preventDefault();
        navigate(href);
      }}
    >
      <span className="font-medium group-hover:underline">
        {machineName(n)}{" "}
        <ArrowUpRight className="inline size-3 text-muted-foreground" />
      </span>
      <span className="block text-xs text-muted-foreground">
        {[
          displayID(n),
          n.Cluster,
          n.Parent,
          source && n.ID !== "local"
            ? source === "local"
              ? "Local"
              : "Agent"
            : "",
        ]
          .filter(Boolean)
          .join(" · ")}
      </span>
    </Link>
  );
}

function Choice({
  name,
  value,
  options,
  onChange,
}: {
  name: string;
  value: string;
  options: string[];
  onChange: (v: string) => void;
}) {
  const values = [...new Set([...options, value].filter(Boolean))];
  return (
    <Select
      value={value || "*"}
      onValueChange={(v) => onChange(v === "*" ? "" : v)}
    >
      <SelectTrigger
        aria-label={name}
        className="w-full sm:w-auto sm:max-w-52 text-xs"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="*">All {name.toLowerCase()}</SelectItem>
        {values.map((v) => (
          <SelectItem key={v} value={v}>
            {name === "Runtimes" ? labels[v] : v}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function Toolbar({
  nodes,
  filters: f,
  change,
  storage = false,
}: {
  nodes: Machine[];
  filters: Filters;
  change: (f: Filters) => void;
  storage?: boolean;
}) {
  const clusters = nodes.map((n) => n.Cluster || "").filter(Boolean);
  const hosts = nodes
    .filter((n) => n.Cluster && (!f.cluster || n.Cluster === f.cluster))
    .map((n) => hostKey(n.Cluster!, n.Parent || n.Name));
  return (
    <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
      <label className="col-span-full relative sm:flex-1 sm:min-w-52">
        <Search className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
        <Input
          className="pl-9"
          type="search"
          aria-label="Search inventory"
          placeholder={
            storage ? "Machine, mount, device…" : "Name, machine, image, port…"
          }
          value={f.query}
          onChange={(e) => change({ ...f, query: e.target.value })}
        />
      </label>
      {(clusters.length > 0 || f.cluster) && (
        <Choice
          name="Clusters"
          value={f.cluster}
          options={clusters}
          onChange={(cluster) => change({ ...f, cluster, host: "" })}
        />
      )}
      {(hosts.length > 0 || f.host) && (
        <Choice
          name="Hosts"
          value={f.host}
          options={hosts}
          onChange={(host) => change({ ...f, host })}
        />
      )}
      <Choice
        name="Types"
        value={f.kind}
        options={nodes.map(kindLabel)}
        onChange={(kind) => change({ ...f, kind })}
      />
      {!storage && (
        <Choice
          name="Runtimes"
          value={f.runtime}
          options={["docker", "podman"]}
          onChange={(runtime) => change({ ...f, runtime })}
        />
      )}
      <Choice
        name="Statuses"
        value={f.status}
        options={
          storage
            ? ["Normal", "Warning", "Critical", "Unknown", "Unavailable"]
            : ["Running", "Stopped", "Unavailable"]
        }
        onChange={(status) => change({ ...f, status, issues: false })}
      />
      <Button
        variant="outline"
        aria-pressed={f.issues}
        className="text-xs aria-pressed:bg-secondary aria-pressed:text-amber-400"
        onClick={() => change({ ...f, issues: !f.issues, status: "" })}
      >
        <TriangleAlert />
        Issues only
      </Button>
      {Object.keys(f).some((key) => f[key as keyof Filters]) && (
        <Button
          variant="ghost"
          className="text-xs"
          onClick={() => change(initialFilters)}
        >
          Clear filters
        </Button>
      )}
    </div>
  );
}

export function Summary({ items }: { items: [string, number | string][] }) {
  return (
    <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
      {items.map(([label, count]) => (
        <Card key={label}>
          <div className="text-xs text-muted-foreground">{label}</div>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{count}</p>
        </Card>
      ))}
    </div>
  );
}

export type InventoryRow = { key: string; cells: ReactNode[] };
export function InventoryTable({
  title,
  columns,
  rows,
  empty,
}: {
  title: string;
  columns: string[];
  rows: InventoryRow[];
  empty?: string;
}) {
  const [limit, setLimit] = useState(100);
  return (
    <Card className="space-y-3">
      <h2 className="text-sm font-medium">
        {title} <span className="text-muted-foreground">· {rows.length}</span>
      </h2>
      {rows.length ? (
        <Table aria-label={title} className="text-xs tabular-nums max-md:block">
          <TableHeader className="max-md:sr-only">
            <TableRow>
              {columns.map((c) => (
                <TableHead key={c} className="text-muted-foreground">
                  {c}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody className="max-md:block">
            {rows.slice(0, limit).map((row) => (
              <TableRow key={row.key} className="max-md:block max-md:py-2">
                {row.cells.map((cell, i) => (
                  <TableCell
                    key={columns[i]}
                    className="whitespace-normal wrap-anywhere max-md:grid max-md:grid-cols-[32%_1fr] max-md:gap-2 max-md:px-0 max-md:py-1 md:max-w-64"
                  >
                    <span
                      aria-hidden
                      className="text-muted-foreground md:hidden"
                    >
                      {columns[i]}
                    </span>
                    <div>{cell ?? "—"}</div>
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <p className="text-sm text-muted-foreground">
          {empty || "No matching entries"}
        </p>
      )}
      {rows.length > limit && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => setLimit(limit + 100)}
        >
          Show more ({rows.length - limit})
        </Button>
      )}
    </Card>
  );
}

export function Unavailable({
  missing,
}: {
  missing: ReturnType<typeof coverage>;
}) {
  if (!missing.length) return null;
  return (
    <InventoryTable
      title="Unavailable by machine"
      columns={["Machine", "Reason"]}
      rows={missing.map(({ n, reasons }) => ({
        key: n.ID,
        cells: [
          <MachineLink key={n.ID} n={n} tab="Summary" />,
          reasons.join("  /  "),
        ],
      }))}
    />
  );
}
