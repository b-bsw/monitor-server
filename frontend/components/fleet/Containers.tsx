"use client";
import { useState } from "react";
import { useData } from "@/hooks/useData";
import { machineKeywords } from "../machines/model";
import {
  InventoryTable,
  MachineLink,
  Summary,
  Toolbar,
  Unavailable,
} from "./InventoryUI";
import {
  containerRows,
  coverage,
  initialFilters,
  labels,
  matchesScope,
  matchesText,
  type InventoryNode,
} from "./inventory";

export function Containers() {
  const [f, change] = useState(initialFilters);
  const { data, error } = useData<{ nodes: InventoryNode[] }>(
    "/api/overview/containers",
    5000,
  );
  if (!data)
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {error ? "Unable to load containers. Retrying…" : "Loading containers…"}
      </p>
    );
  const { nodes } = data;
  const rows = containerRows(nodes, f);
  const missing = coverage(nodes, f);
  const running = rows.filter(({ c }) => c.running).length;
  const docker = rows.filter(({ runtime }) => runtime === "docker").length;
  const noReadings = !nodes.some(
    (n) =>
      matchesScope(n, f) &&
      (f.runtime ? n.sources[f.runtime] : n.sources.docker || n.sources.podman),
  );
  const empty = nodes
    .filter((n) => matchesScope(n, f))
    .flatMap((n) =>
      (["docker", "podman"] as const)
        .filter(
          (r) =>
            (!f.runtime || f.runtime === r) &&
            n.sources[r] &&
            !n[r]?.length &&
            matchesText(f.query, ...machineKeywords(n), r),
        )
        .map((r) => n.Name + " · " + labels[r]),
    );
  return (
    <>
      <Toolbar nodes={nodes} filters={f} change={change} />
      <Summary
        items={[
          ["Total", noReadings ? "—" : rows.length],
          ["Running", noReadings ? "—" : running],
          ["Stopped", noReadings ? "—" : rows.length - running],
          ["Machines missing data", missing.length],
        ]}
      />
      <InventoryTable
        title={
          noReadings
            ? "Containers"
            : `Docker ${docker} · Podman ${rows.length - docker}`
        }
        columns={[
          "Container",
          "Runtime",
          "Machine",
          "Status",
          "Image",
          "Ports",
        ]}
        empty="No matching containers from available sources"
        rows={rows.map(({ n, c, runtime }) => ({
          key: [n.ID, runtime, c.id].join("/"),
          cells: [
            <div key="name" className="font-medium">
              {c.name || c.id.slice(0, 12)}
              <div className="font-mono text-muted-foreground">
                {c.id.slice(0, 12)}
              </div>
            </div>,
            labels[runtime],
            <MachineLink
              key="machine"
              n={n}
              source={n.sources[runtime]}
              tab="Containers"
            />,
            <span
              key="status"
              className={c.running ? "text-emerald-400" : "text-red-400"}
            >
              {c.status || (c.running ? "Running" : "Stopped")}
            </span>,
            c.image || "—",
            c.ports.length
              ? c.ports.map((port, i) => <div key={i}>{port}</div>)
              : "—",
          ],
        }))}
      />
      {!f.status && !f.issues && empty.length > 0 && (
        <p className="text-xs text-muted-foreground">
          0 containers · {empty.join(", ")}
        </p>
      )}
      <Unavailable missing={missing} />
    </>
  );
}
