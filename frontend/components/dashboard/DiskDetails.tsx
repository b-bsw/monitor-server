import { PanelLabel } from "./PanelLabel";
import type { DiskInfo } from "@/types";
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

export function DiskDetails({ filesystems }: { filesystems: DiskInfo[] }) {
  const columns = [
    "Mount",
    "Device",
    "Filesystem",
    "Total",
    "Used",
    "Free",
    "Free inodes",
    "Total inodes",
  ];
  return (
    <Card id="disk-details" className="col-span-full space-y-4">
      <h2 className="text-sm font-medium">
        <PanelLabel panel="disk" className="text-sm text-inherit">
          Filesystems · {filesystems.length}
        </PanelLabel>
      </h2>
      <Table aria-label="Filesystems" className="text-xs tabular-nums">
        <TableHeader>
          <TableRow>
            {columns.map((c) => (
              <TableHead key={c}>{c}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {filesystems.map((f) => (
            <TableRow key={f.path}>
              <TableCell>{f.path}</TableCell>
              <TableCell>{f.device || "—"}</TableCell>
              <TableCell>{f.filesystem || "—"}</TableCell>
              <TableCell>{formatBytes(f.total)}</TableCell>
              <TableCell>{formatBytes(f.used)}</TableCell>
              <TableCell>{formatBytes(f.free)}</TableCell>
              <TableCell>{f.inodes_total ? f.inodes_free : "—"}</TableCell>
              <TableCell>{f.inodes_total || "—"}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  );
}
