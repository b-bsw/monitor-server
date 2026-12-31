import type { Machine } from "../machines/model";
import { filesystems, primaryDisk } from "./hardware";
import { CapacityReading, DetailTabs } from "./HardwareReadings";

export function DiskDetails({ node }: { node: Machine }) {
  const mounts = filesystems(node);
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
          <CapacityReading label="Primary disk" data={primaryDisk(node)} />
        ),
        Filesystems: mounts.length ? (
          <ul className="space-y-4 divide-y">
            {mounts.map((mount, i) => (
              <li key={mount.path + i} className="space-y-3 pb-4 last:pb-0">
                <h3 className="wrap-anywhere text-sm font-medium">
                  {mount.path || "—"}
                </h3>
                <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {Object.entries({
                    Device: mount.device || "—",
                    Filesystem: mount.filesystem || "—",
                    "Free inodes": mount.inodes_free?.toLocaleString() ?? "—",
                    "Total inodes": mount.inodes_total?.toLocaleString() ?? "—",
                  }).map(([name, value]) => (
                    <div key={name}>
                      <dt className="mb-1 text-muted-foreground">{name}</dt>
                      <dd className="wrap-anywhere">{value}</dd>
                    </div>
                  ))}
                </dl>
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
