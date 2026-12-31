import { Thermometer } from "lucide-react";
import { DashboardLink } from "@/components/DashboardLink";
import { isCpuSensor, type temperatureHost } from "./hardware";

type Sensor = { name: string; celsius: number | null };
type Host = ReturnType<typeof temperatureHost>;

const normal = { label: "Normal", color: "text-emerald-400", limit: 70 };
const warm = { label: "Warm", color: "text-amber-400", limit: 85 };
const hot = { label: "Hot", color: "text-red-400" };

function band(value: number) {
  return value > warm.limit ? hot : value > normal.limit ? warm : normal;
}

export function TemperatureValue({
  value,
  host,
}: {
  value: number;
  host?: Host;
}) {
  const { label, color } = band(value);
  return (
    <span className="inline-flex min-w-0 flex-col gap-0.5">
      <span className={"inline-flex flex-wrap items-baseline gap-x-2 " + color}>
        <span className="whitespace-nowrap font-semibold tabular-nums">
          {value.toFixed(1)} °C
        </span>
        <span className="text-xs">{label}</span>
      </span>
      {host && <HostLabel host={host} />}
    </span>
  );
}

function HostLabel({ host }: { host: NonNullable<Host> }) {
  return (
    <span className="basis-full text-xs font-normal wrap-anywhere text-muted-foreground">
      Proxmox host
      {host.name && (
        <>
          {" "}
          ·{" "}
          <bdi className="inline-block max-w-full align-bottom">
            {host.name}
          </bdi>
        </>
      )}
    </span>
  );
}

export function CpuTemperatureLine({
  value,
  host,
}: {
  value: number;
  host?: Host;
}) {
  return (
    <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-sm">
      <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
        <Thermometer className="size-3.5" aria-hidden />
        CPU temperature
      </span>
      <TemperatureValue value={value} />
      {host && <HostLabel host={host} />}
    </div>
  );
}

function sensorLabel(name: string) {
  return name
    .replaceAll("_", " ")
    .replace(/^coretemp (core|package) /i, "$1 ")
    .replace(/^package(?: id)?\b/i, "Package")
    .replace(/^core[ -]?(\d+)$/i, "Core $1")
    .replace(/^cpu\b/i, "CPU");
}

const natural = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

export function TemperatureSensors({
  sensors,
  cpuOnly = false,
}: {
  sensors: Sensor[];
  cpuOnly?: boolean;
}) {
  const rows = sensors
    .map(({ name, celsius }) => ({
      name,
      celsius,
      label: sensorLabel(name),
      cpu: cpuOnly || isCpuSensor(name),
    }))
    .sort(
      (a, b) =>
        Number(b.cpu) - Number(a.cpu) || natural.compare(a.label, b.label),
    );
  return (
    <dl className="grid gap-x-6 gap-y-4 text-xs @min-[28rem]:grid-cols-2 @min-[48rem]:grid-cols-3 @min-[64rem]:grid-cols-4">
      {rows.map(({ name, celsius, label, cpu }, i) => {
        const value =
          celsius != null && Number.isFinite(celsius) ? celsius : null;
        const level = cpu && value != null ? band(value) : undefined;
        return (
          <div
            key={name + i}
            className="grid grid-cols-[1fr_auto] items-baseline gap-x-2 gap-y-1.5"
          >
            <dt title={name} className="wrap-anywhere text-zinc-300">
              {label}
            </dt>
            <dd
              className={
                "whitespace-nowrap font-medium tabular-nums " +
                (level?.color ?? "text-zinc-300")
              }
            >
              {level && <span className="sr-only">{level.label} </span>}
              {value != null ? value.toFixed(1) + " °C" : "—"}
            </dd>
            {cpu && (
              <div
                aria-hidden
                className="col-span-full h-1.5 overflow-hidden rounded-full bg-muted"
              >
                {level && value != null && (
                  <div
                    className={
                      "h-full rounded-full bg-current motion-safe:transition-[width] " +
                      level.color
                    }
                    style={{ width: Math.max(0, Math.min(100, value)) + "%" }}
                  />
                )}
              </div>
            )}
          </div>
        );
      })}
    </dl>
  );
}

export function CpuTemperatureDetails({
  temperature,
  sensors,
  host,
}: {
  temperature?: number;
  sensors: Sensor[];
  host?: Host;
}) {
  const readings = sensors.filter(
    (s) => s.name !== "Reported temperature" || s.celsius !== temperature,
  );
  // Package and board sensors are not cores, and core indices need not match threads.
  const peak = readings.reduce<Sensor | undefined>((best, s) => {
    if (
      s.celsius == null ||
      !Number.isFinite(s.celsius) ||
      !/(?:^|[ _-])core[ _-]?\d+(?:$|[ _-])/i.test(s.name)
    )
      return best;
    return best?.celsius != null && best.celsius >= s.celsius ? best : s;
  }, undefined);
  if (temperature == null && !readings.length)
    return (
      <p className="text-muted-foreground">
        {host
          ? "No current CPU temperature from the Proxmox host."
          : "No CPU temperature sensors were reported for this machine."}
      </p>
    );
  return (
    <div className="space-y-4">
      {host && (
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-muted-foreground">
          <span>Physical cores on Proxmox host</span>
          {host.id && host.name && (
            <DashboardLink
              href={"/dashboard?node=beszel." + encodeURIComponent(host.id)}
              className="wrap-anywhere text-foreground underline underline-offset-4"
            >
              <bdi>{host.name}</bdi>
            </DashboardLink>
          )}
          {host.sampledAt && (
            <time dateTime={host.sampledAt} className="tabular-nums">
              · {new Date(host.sampledAt).toLocaleTimeString()}
            </time>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-4 @min-[24rem]:gap-x-8">
        {temperature != null && (
          <div>
            <div className="mb-1 text-muted-foreground">CPU temperature</div>
            <div className="text-lg @min-[24rem]:text-xl">
              <TemperatureValue value={temperature} />
            </div>
          </div>
        )}
        {peak?.celsius != null && (
          <div>
            <div className="mb-1 wrap-anywhere text-muted-foreground">
              Hottest core · {sensorLabel(peak.name)}
            </div>
            <div className="text-lg @min-[24rem]:text-xl">
              <TemperatureValue value={peak.celsius} />
            </div>
          </div>
        )}
        <dl
          aria-label="CPU temperature colors"
          className="flex w-full justify-between gap-2 text-muted-foreground @min-[40rem]:ml-auto @min-[40rem]:w-auto @min-[40rem]:gap-6"
        >
          {(
            [
              [normal, "≤" + normal.limit + "°C"],
              [warm, ">" + normal.limit + " to " + warm.limit + "°C"],
              [hot, ">" + warm.limit + "°C"],
            ] as const
          ).map(([level, range]) => (
            <div key={level.label}>
              <dt className={"mb-0.5 font-medium " + level.color}>
                {level.label}
              </dt>
              <dd>{range}</dd>
            </div>
          ))}
        </dl>
      </div>
      {!!readings.length && (
        <div className="border-t pt-4">
          <TemperatureSensors sensors={readings} cpuOnly />
        </div>
      )}
    </div>
  );
}
