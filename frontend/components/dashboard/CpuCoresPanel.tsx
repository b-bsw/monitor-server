import type { Machine } from "../machines/model";
import { cpuReadings, validPercent } from "./hardware";
import { DetailTabs, UsageMeter } from "./HardwareReadings";

const labels = {
  user: "User",
  system: "System",
  nice: "Nice",
  idle: "Idle",
  iowait: "I/O wait",
  irq: "IRQ",
  softirq: "Soft IRQ",
  steal: "Steal",
};

export function CpuCoresPanel({ node }: { node: Machine }) {
  const { usage, cores, details, load, times, sensors, temperature } =
    cpuReadings(node);
  const hasCores = cores?.some(validPercent);
  const fields = {
    Model:
      node.Hardware?.cpu_details?.model_scope === "pve_host" && details?.model
        ? details.model + " · Proxmox host"
        : details?.model,
    "CPU temperature":
      temperature != null ? temperature.toFixed(1) + " °C" : undefined,
    Architecture: details?.arch,
    Sockets: details?.sockets,
    "Physical cores": details?.physical,
    "Logical CPUs": details?.logical ?? (cores?.length || undefined),
    Frequency:
      details?.mhz != null ? details.mhz.toFixed(0) + " MHz" : undefined,
    Cache: details?.caches?.join(", "),
    "Load average · 1m / 5m / 15m":
      load &&
      [load.load1, load.load5, load.load15]
        .map((v) => v?.toFixed(2) ?? "—")
        .join(" / "),
  };
  const missing = (
    <p className="text-muted-foreground">
      Per-core usage was not reported for this machine.
    </p>
  );
  return (
    <DetailTabs
      label="CPU details"
      initial={hasCores ? "Cores" : "Overview"}
      tabs={{
        Overview: (
          <div className="space-y-4">
            <UsageMeter label="CPU" value={usage} />
            {!hasCores && missing}
            {Object.values(fields).some((v) => v != null) && (
              <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                {Object.entries(fields).map(([key, value]) => (
                  <div
                    key={key}
                    className={
                      key === "Model" ||
                      key === "Cache" ||
                      key.startsWith("Load")
                        ? "col-span-2"
                        : ""
                    }
                  >
                    <dt className="mb-1 text-muted-foreground">{key}</dt>
                    <dd className="wrap-anywhere">{value ?? "—"}</dd>
                  </div>
                ))}
              </dl>
            )}
            {times && (
              <>
                <h3 className="border-t pt-3 font-medium">
                  CPU time · last interval
                </h3>
                <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                  {Object.entries(labels).map(([key, label]) => (
                    <UsageMeter
                      key={key}
                      label={label}
                      value={times[key]}
                      warn={false}
                      color={key === "idle" ? "bg-zinc-500" : undefined}
                    />
                  ))}
                </div>
              </>
            )}
          </div>
        ),
        Cores: hasCores ? (
          <div className="space-y-4">
            <UsageMeter label="Overall" value={usage} />
            <div
              role="region"
              aria-label="Per-core CPU usage"
              className="grid gap-x-6 gap-y-3 border-t pt-4 sm:grid-cols-2 @min-[54rem]:grid-cols-4"
            >
              {cores?.map((value, index) => (
                <UsageMeter key={index} label={"CPU " + index} value={value} />
              ))}
            </div>
          </div>
        ) : (
          missing
        ),
        Temperature:
          sensors.length || temperature != null ? (
            <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
              {!node.Local && temperature != null && (
                <div className="flex justify-between gap-2 border-b py-2 sm:col-span-2">
                  <dt className="text-muted-foreground">CPU temperature</dt>
                  <dd>{temperature.toFixed(1)} °C</dd>
                </div>
              )}
              {sensors.map(({ name, celsius }, i) => (
                <div
                  key={name + i}
                  className="flex justify-between gap-2 border-b py-2"
                >
                  <dt className="wrap-anywhere text-muted-foreground">
                    {name.replaceAll("_", " ")}
                  </dt>
                  <dd className="shrink-0">
                    {celsius != null ? celsius.toFixed(1) + " °C" : "—"}
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-muted-foreground">
              No temperature sensors were reported for this machine.
            </p>
          ),
      }}
    />
  );
}
