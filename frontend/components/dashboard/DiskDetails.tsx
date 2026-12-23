import { PanelLabel } from "./PanelLabel";
import type { ReactNode } from "react";
import type { DiskInfo, DiskHealth } from "@/types";
import { formatBytes } from "@/lib/format";
import { Card } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

function Section({
  title,
  columns,
  rows,
}: {
  title: string;
  columns: string[];
  rows: ReactNode[][];
}) {
  if (!rows.length) return null;
  return (
    <section className="space-y-2">
      <h3 className="text-xs font-medium text-muted-foreground">
        {title} · {rows.length}
      </h3>
      <Table aria-label={title} className="text-xs tabular-nums">
        <TableHeader>
          <TableRow>
            {columns.map((c) => (
              <TableHead key={c}>{c}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row, i) => (
            <TableRow key={i}>
              {row.map((cell, j) => (
                <TableCell key={columns[j]}>{cell ?? "—"}</TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </section>
  );
}
export function DiskDetails({
  health,
  filesystems,
}: {
  health?: DiskHealth;
  filesystems: DiskInfo[];
}) {
  const devices = health?.devices ?? [];
  const errors = Object.entries(health?.errors ?? {});
  const drives = devices.filter((d) => d.kind === "disk");
  const parts = devices.filter((d) => d.kind === "part");
  return (
    <Card id="disk-details" className="col-span-full space-y-4">
      <h2 className="text-sm font-medium">
        <PanelLabel panel="disk" className="text-sm text-inherit">
          Disk health
        </PanelLabel>
      </h2>
      {errors.map(([name, status]) => (
        <p key={name} className="break-words text-xs text-amber-400">
          {name} ·{" "}
          {status === "permission denied"
            ? "Permission denied"
            : status === "unsupported"
              ? "Unsupported"
              : "Unavailable"}
        </p>
      ))}
      {!drives.length && (
        <p className="text-xs text-muted-foreground">
          Device inventory unavailable
        </p>
      )}
      <Section
        title="Disks"
        columns={[
          "Device",
          "Model",
          "Type",
          "Capacity",
          "SMART",
          "Temp",
          "Power on",
          "Wear used",
        ]}
        rows={drives.map((d) => [
          d.name,
          d.model,
          d.media,
          d.size ? formatBytes(d.size) : null,
          d.passed == null ? (
            "Unknown"
          ) : (
            <span
              key="status"
              className={d.passed ? "text-emerald-400" : "text-red-400"}
            >
              {d.passed ? "Passed" : "Failed"}
            </span>
          ),
          d.temperature != null ? d.temperature + " °C" : null,
          d.hours != null ? d.hours + " h" : null,
          d.wear != null ? d.wear + "%" : null,
        ])}
      />
      <Section
        title="Disk I/O"
        columns={[
          "Device",
          "Read MB/s",
          "Write MB/s",
          "Read IOPS",
          "Write IOPS",
        ]}
        rows={drives.map(({ name, rates: r }) => [
          name,
          r ? (r.read / 1e6).toFixed(2) : null,
          r ? (r.write / 1e6).toFixed(2) : null,
          r?.read_ops.toFixed(1),
          r?.write_ops.toFixed(1),
        ])}
      />
      <Section
        title="Partitions"
        columns={["Device", "Capacity"]}
        rows={parts.map((d) => [d.name, d.size ? formatBytes(d.size) : null])}
      />
      <Section
        title="Filesystems"
        columns={[
          "Mount",
          "Device",
          "Filesystem",
          "Total",
          "Used",
          "Free",
          "Free inodes",
          "Total inodes",
        ]}
        rows={filesystems.map((f) => [
          f.path,
          f.device,
          f.filesystem,
          formatBytes(f.total),
          formatBytes(f.used),
          formatBytes(f.free),
          f.inodes_total ? f.inodes_free : null,
          f.inodes_total || null,
        ])}
      />
    </Card>
  );
}
