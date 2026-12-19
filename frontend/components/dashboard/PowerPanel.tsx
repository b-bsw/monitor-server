"use client";

import { Zap } from "lucide-react";
import { Card } from "@/components/ui/card";
import { useData } from "@/hooks/useData";

type Point = { time: number; watts: number; gap?: boolean };
type Total = { kwh: number; seconds: number; coverage: number };
type Series = { version: number; time: number; samples: Point[] };
export type PowerReading = Series & {
  assigned: true;
  name: string;
  watts: number | null;
  problem: string;
  usage: { today: Total; month: Total; cost?: number; projected?: number };
};

const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "THB",
  currencyDisplay: "narrowSymbol",
});
function energy(total: Total) {
  return total.seconds
    ? total.kwh.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 4,
      }) + " kWh"
    : "—";
}
function coverage(total: Total) {
  return total.coverage > 0 && total.coverage < 0.1
    ? "<0.1%"
    : total.coverage.toFixed(1) + "%";
}

function PowerGraph({
  series,
  day = false,
}: {
  series: Series;
  day?: boolean;
}) {
  const duration = day ? 86400000 : 60000;
  const start = series.time - duration;
  const points = series.samples.filter(
    (p) => p.time >= start && p.time <= series.time,
  );
  if (!points.length)
    return (
      <p className="py-4 text-xs text-muted-foreground">
        Waiting for readings…
      </p>
    );
  const peak = Math.max(1, ...points.map((p) => p.watts));
  const height = day ? 140 : 40;
  const path = points
    .map((p, i) => {
      const x = (1000 * (p.time - start)) / duration;
      const y = height - 3 - ((height - 6) * p.watts) / peak;
      const previous = points[i - 1];
      const gap =
        !previous || p.gap || p.time - previous.time > (day ? 60000 : 2500);
      return (
        (gap ? "M" : "L") +
        x.toFixed(2) +
        " " +
        y.toFixed(2) +
        (gap ? "h0.1" : "")
      );
    })
    .join(" ");
  return (
    <div className="flex gap-2 text-xs text-muted-foreground">
      <div className="min-w-0 flex-1">
        <svg
          role="img"
          aria-label={
            day
              ? "Power over the last 24 hours"
              : "Power over the last 60 seconds"
          }
          className="min-w-0 grow"
          width="100%"
          height={height}
          viewBox={`0 0 1000 ${height}`}
          preserveAspectRatio="none"
        >
          <path
            d={path}
            stroke="currentColor"
            className="text-amber-400"
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
            fill="none"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <div className="flex justify-between mt-1">
          {day ? (
            <>
              <span>24h ago</span>
              <span>18h</span>
              <span>12h</span>
              <span>6h</span>
            </>
          ) : (
            <span>60s ago</span>
          )}
          <span>Now</span>
        </div>
      </div>
      {day && (
        <div className="shrink-0 flex flex-col justify-between text-right pb-5">
          <span>{peak.toFixed(1)} W</span>
          <span>0 W</span>
        </div>
      )}
    </div>
  );
}

export function PowerPanel({ data }: { data: PowerReading }) {
  const { today, month, projected } = data.usage;
  return (
    <div className="@container grid items-center tabular-nums">
      <div className="grid items-center gap-3 @3xl:grid-cols-[1fr_2fr_2fr] @3xl:gap-6">
        <div className="space-y-2">
          <div className="flex min-w-0 items-center gap-1.5 pr-6 text-xs text-zinc-400">
            <Zap size={14} className="shrink-0 text-amber-400" /> Power
            {data.name && <span className="truncate">· {data.name}</span>}
          </div>
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="text-2xl font-semibold">
              {data.watts == null ? "—" : data.watts.toFixed(1)}{" "}
              <span className="text-sm text-zinc-400">W</span>
            </span>
            {data.watts == null && (
              <span className="text-xs text-amber-400">
                {data.problem ? "Offline" : "Connecting…"}
              </span>
            )}
          </div>
        </div>
        <PowerGraph series={data} />
        <dl className="flex flex-wrap gap-3 border-t pt-3 text-xs @3xl:border-l @3xl:border-t-0 @3xl:pt-0 @3xl:pl-6 @3xl:pr-5">
          <div className="grow">
            <dt className="text-zinc-400">Today</dt>
            <dd>{energy(today)}</dd>
          </div>
          <div className="grow">
            <dt className="text-zinc-400">This month</dt>
            <dd>{energy(month)}</dd>
          </div>
          {projected != null && (
            <div className="grow">
              <dt className="text-zinc-400">Est. month-end</dt>
              <dd>{currency.format(projected)}</dd>
            </div>
          )}
        </dl>
      </div>
    </div>
  );
}

export function PowerDetails({
  machine,
  data,
}: {
  machine: string;
  data: PowerReading;
}) {
  const history = useData<Series>(
    "/api/power/history?node=" +
      encodeURIComponent(machine) +
      "&version=" +
      data.version,
    data.usage.today.seconds === 0 && !data.problem ? 1000 : 30000,
  );
  const { today, month, cost, projected } = data.usage;
  return (
    <Card id="power-details" className="col-span-full space-y-4 tabular-nums">
      <div className="flex items-center flex-wrap gap-2">
        <h2 className="text-sm font-medium">Power · Last 24 hours</h2>
        <span className="text-xs text-muted-foreground">
          1 minute averages · Asia/Bangkok
        </span>
      </div>
      {data.problem && (
        <p role="status" className="text-xs text-amber-400">
          {data.problem}
        </p>
      )}
      {history.data?.version === data.version ? (
        <PowerGraph series={history.data} day />
      ) : (
        <p className="text-xs text-muted-foreground">
          {history.error ? "Power history unavailable" : "Loading history…"}
        </p>
      )}
      <dl className="grid grid-cols-2 gap-4 border-t pt-4 text-xs sm:grid-cols-4">
        <div>
          <dt className="text-muted-foreground">Today</dt>
          <dd className="my-1 font-medium">{energy(today)}</dd>
          <dd className="text-muted-foreground">{coverage(today)} coverage</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">This month</dt>
          <dd className="my-1 font-medium">{energy(month)}</dd>
          <dd className="text-muted-foreground">{coverage(month)} coverage</dd>
        </div>
        {cost != null && projected != null && (
          <>
            <div>
              <dt className="text-muted-foreground">Cost so far</dt>
              <dd className="mt-1 font-medium">{currency.format(cost)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Est. month-end</dt>
              <dd className="mt-1 font-medium">{currency.format(projected)}</dd>
            </div>
          </>
        )}
      </dl>
    </Card>
  );
}
