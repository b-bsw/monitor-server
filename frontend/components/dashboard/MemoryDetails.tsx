import type { Machine } from "../machines/model";
import { formatBytes } from "@/lib/format";
import { memoryReadings, speedLabel } from "./hardware";
import { CapacityReading, DetailTabs, ReadingGrid } from "./HardwareReadings";

export function MemoryDetails({ node }: { node: Machine }) {
  const { ram, speed, swap } = memoryReadings(node);
  const info = node.Hardware?.ram;
  return (
    <DetailTabs
      label="Memory details"
      tabs={{
        Overview: (
          <>
            <CapacityReading label="RAM" data={ram} color="bg-green-500" />
            <div className="mt-4 border-t pt-3">
              <ReadingGrid
                fields={{
                  [speedLabel(speed)]: speed?.rates_mts?.length
                    ? speed.rates_mts.join(" / ") + " MT/s"
                    : "—",
                  ...(info?.buffer_cache_bytes != null && {
                    "Buffer / cache": formatBytes(info.buffer_cache_bytes),
                  }),
                  ...(info?.zfs_arc_bytes != null && {
                    "ZFS ARC": formatBytes(info.zfs_arc_bytes),
                  }),
                }}
              />
            </div>
          </>
        ),
        Swap: swap ? (
          <>
            <CapacityReading label="Swap" data={swap} color="bg-violet-500" />
            {swap.total_bytes === 0 && (
              <p className="mt-3 text-muted-foreground">No swap configured.</p>
            )}
            {swap.source && (
              <p className="mt-3 text-muted-foreground">
                Source · {swap.source === "beszel" ? "Beszel" : swap.source}
              </p>
            )}
          </>
        ) : (
          <p className="text-muted-foreground">
            Swap usage was not reported for this machine.
          </p>
        ),
      }}
    />
  );
}
