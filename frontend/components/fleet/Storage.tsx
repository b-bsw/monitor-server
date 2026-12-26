"use client";
import { useState } from "react";
import { useData } from "@/hooks/useData";
import { formatBytes } from "@/lib/format";
import { Progress } from "@/components/ui/progress";
import { coverage, initialFilters } from "./inventory";
import {
  InventoryTable,
  MachineLink,
  Summary,
  Toolbar,
  Unavailable,
} from "./InventoryUI";
import { level, storageRows, usage, type StorageView } from "./storageModel";

const colors = {
  Normal: "bg-emerald-400",
  Warning: "bg-amber-400",
  Critical: "bg-red-400",
  Unknown: "bg-muted",
};
const columns = ["Used", "Total", "Free", "Usage"];
function capacityCells(c?: { total: number; used?: number; free?: number }) {
  const percent = usage(c);
  return [
    c?.used != null ? formatBytes(c.used) : "—",
    c?.total ? formatBytes(c.total) : "—",
    c?.total && c.used != null ? formatBytes(c.free ?? c.total - c.used) : "—",
    percent == null ? (
      "N/A"
    ) : (
      <div key="meter" className="flex min-w-28 items-center gap-2">
        <Progress
          className="h-1.5"
          aria-label="Usage"
          indicatorClassName={colors[level(percent)]}
          value={Math.min(100, Math.max(0, percent))}
        />
        <span className="w-14 shrink-0 text-right">{percent.toFixed(1)}%</span>
      </div>
    ),
  ];
}

export function Storage() {
  const [f, change] = useState(initialFilters);
  const { data, error } = useData<StorageView>("/api/overview/storage", 5000);
  if (!data)
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {error ? "Unable to load storage. Retrying…" : "Loading storage…"}
      </p>
    );
  const { nodes } = data;
  const { pools, resources, mounts, devices } = storageRows(data, f);
  const missing = coverage(nodes, f);
  const physical = devices.filter((item) => !item.virtual);
  const virtual = devices.filter((item) => item.virtual);
  return (
    <>
      <Toolbar nodes={nodes} filters={f} change={change} storage />
      <Summary
        items={[
          ["Proxmox pools", pools.length],
          ["Filesystems", mounts.length],
          ["Physical disks", physical.length],
          ["Machines missing data", missing.length],
        ]}
      />
      {pools.length > 0 && (
        <InventoryTable
          title="Proxmox storage"
          columns={["Pool", "Cluster / hosts", "Type", "Status", ...columns]}
          rows={pools.map((p) => ({
            key: [p.Cluster, p.Name, ...p.Hosts].join("/"),
            cells: [
              p.Name,
              [p.Cluster, ...p.Hosts].join(" · "),
              [p.Type, p.Shared ? "Shared" : ""].filter(Boolean).join(" · ") ||
                "—",
              p.Status || "Unknown",
              ...capacityCells(p.capacity),
            ],
          }))}
        />
      )}
      {resources.length > 0 && (
        <InventoryTable
          title="Proxmox allocations"
          columns={["Machine", "Source", ...columns]}
          rows={resources.map((n) => ({
            key: n.ID,
            cells: [
              <MachineLink key="link" n={n} tab="Summary" />,
              n.Kind === "qemu"
                ? "Virtual disk · capacity only"
                : n.Kind === "lxc"
                  ? "LXC root disk"
                  : "Host root disk",
              ...capacityCells(n.capacity),
            ],
          }))}
        />
      )}
      {(mounts.length > 0 ||
        !(
          resources.length ||
          devices.length ||
          pools.length ||
          missing.length
        )) && (
        <InventoryTable
          title="Filesystems"
          columns={["Machine", "Mount", "Device", "Filesystem", ...columns]}
          rows={mounts.map(({ n, d }) => ({
            key: JSON.stringify([n.ID, d.device, d.path]),
            cells: [
              <MachineLink
                key="link"
                n={n}
                source={n.sources.filesystems}
                tab="Disks"
              />,
              d.path,
              d.device || "—",
              d.filesystem || "—",
              ...capacityCells(d),
            ],
          }))}
        />
      )}
      {[
        { title: "Virtual and guest disks", items: virtual },
        { title: "Physical disks", items: physical },
      ].map(
        ({ title, items }) =>
          items.length > 0 && (
            <InventoryTable
              key={title}
              title={title}
              columns={[
                "Machine",
                "Device",
                "Media",
                "Size",
                "SMART",
                "Temp",
                "Wear",
                "Power-on",
              ]}
              rows={items.map(({ n, d }) => ({
                key: n.ID + "/" + d.name,
                cells: [
                  <MachineLink
                    key="link"
                    n={n}
                    source={n.sources.devices}
                    tab="Disks"
                  />,
                  <div key="device">
                    {d.name}
                    <div className="text-muted-foreground">{d.model}</div>
                  </div>,
                  d.media || "—",
                  d.size ? formatBytes(d.size) : "—",
                  d.passed == null ? (
                    "N/A"
                  ) : (
                    <span
                      key="smart"
                      className={d.passed ? "text-emerald-400" : "text-red-400"}
                    >
                      {d.passed ? "Passed" : "Failed"}
                    </span>
                  ),
                  d.temperature != null ? d.temperature + "°C" : "N/A",
                  d.wear != null ? d.wear + "%" : "N/A",
                  d.hours != null ? d.hours.toLocaleString() + " h" : "N/A",
                ],
              }))}
            />
          ),
      )}
      <Unavailable missing={missing} />
    </>
  );
}
