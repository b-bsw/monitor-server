import type { Machine, Inodes } from "../machines/model";
import { formatBps } from "@/lib/format";
import { filesystems, primaryDisk } from "./hardware";
import { CapacityReading, DetailTabs, ReadingGrid } from "./HardwareReadings";

export function DiskRates({ node }: { node: Machine }) {
  const disk = node.Hardware?.disk;
  if (
    disk?.read_bytes_per_second == null &&
    disk?.write_bytes_per_second == null
  )
    return null;
  return (
    <dl className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-3 text-xs tabular-nums">
      {(
        [
          ["Read", disk.read_bytes_per_second],
          ["Write", disk.write_bytes_per_second],
        ] as const
      ).map(([name, rate]) => (
        <div className="flex gap-2" key={name}>
          <dt className="text-muted-foreground">{name}</dt>
          <dd>{rate != null ? formatBps(rate) : "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

function inodeFields(inodes?: Inodes) {
  if (!inodes) return {};
  return {
    "Used inodes": inodes.used?.toLocaleString(),
    "Free inodes": inodes.free?.toLocaleString(),
    "Total inodes": inodes.total?.toLocaleString(),
    "Inode usage":
      inodes.used_percent != null
        ? inodes.used_percent.toFixed(1) + "%"
        : undefined,
  };
}

export function DiskDetails({ node }: { node: Machine }) {
  const mounts = filesystems(node);
  const disk = node.Hardware?.disk;
  return (
    <DetailTabs
      label="Disk details"
      tabs={{
        Overview: node.Local ? (
          <div className="space-y-4 divide-y">
            {mounts.map((mount, i) => (
              <div key={mount.path + i} className="pb-4 last:pb-0">
                <CapacityReading label={mount.path} data={mount} />
              </div>
            ))}
          </div>
        ) : (
          <>
            <CapacityReading label="Primary disk" data={primaryDisk(node)} />
            <DiskRates node={node} />
            {(disk?.device || disk?.filesystem || disk?.inodes) && (
              <div className="mt-3 border-t pt-3">
                <ReadingGrid
                  fields={{
                    Device: disk.device,
                    Filesystem: disk.filesystem,
                    ...inodeFields(disk.inodes),
                  }}
                />
              </div>
            )}
          </>
        ),
        Filesystems: mounts.length ? (
          <ul className="space-y-4 divide-y">
            {mounts.map((mount, i) => (
              <li key={mount.path + i} className="space-y-3 pb-4 last:pb-0">
                <h3 className="wrap-anywhere text-sm font-medium">
                  {mount.path || "—"}
                </h3>
                <ReadingGrid
                  fields={{
                    Device: mount.device || "—",
                    Filesystem: mount.filesystem || "—",
                    ...(mount.major_minor && {
                      "Major / minor": mount.major_minor,
                    }),
                    ...(mount.inodes
                      ? inodeFields(mount.inodes)
                      : {
                          "Free inodes": mount.inodes_free?.toLocaleString(),
                          "Total inodes": mount.inodes_total?.toLocaleString(),
                        }),
                  }}
                />
                <CapacityReading label="Usage" data={mount} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">
            No filesystem mounts were reported for this machine.
          </p>
        ),
      }}
    />
  );
}
