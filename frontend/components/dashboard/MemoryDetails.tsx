import type { Machine } from "../machines/model";
import { memoryReadings } from "./hardware";
import { CapacityReading, DetailTabs } from "./HardwareReadings";

export function MemoryDetails({ node }: { node: Machine }) {
  const { ram, speed, swap } = memoryReadings(node);
  return (
    <DetailTabs
      label="Memory details"
      tabs={{
        Overview: (
          <>
            <CapacityReading label="RAM" data={ram} color="bg-green-500" />
            <dl className="mt-4 flex flex-wrap justify-between gap-2 border-t pt-3">
              <dt className="text-muted-foreground">
                RAM speed{speed?.rated && " (rated)"}
              </dt>
              <dd>
                {speed?.rates_mts?.length
                  ? speed.rates_mts.join(" / ") + " MT/s"
                  : "—"}
              </dd>
            </dl>
          </>
        ),
        Swap: swap ? (
          <>
            <CapacityReading label="Swap" data={swap} color="bg-violet-500" />
            {swap.total_bytes === 0 && (
              <p className="mt-3 text-muted-foreground">No swap configured.</p>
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
