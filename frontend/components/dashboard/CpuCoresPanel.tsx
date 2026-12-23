"use client";

import { PanelLabel } from "./PanelLabel";
import type { CPUInfo, CPUTempInfo } from "@/types";
import { Collapsible, Tabs } from "radix-ui";
import { ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";

export function CpuCoresPanel({
  values,
  cpu,
  temperature,
}: {
  values?: number[];
  cpu?: CPUInfo;
  temperature?: CPUTempInfo;
}) {
  return (
    <Collapsible.Content asChild>
      <Card className="col-span-full motion-safe:data-[state=open]:animate-in motion-safe:data-[state=closed]:animate-out fade-in-0 fade-out-0 duration-150">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <h2 className="text-sm font-medium">
            <PanelLabel panel="cpu" className="text-sm text-inherit">
              CPU details
            </PanelLabel>
          </h2>
          <span className="text-xs text-muted-foreground">
            {values?.length ? values.length + " logical CPUs" : ""}
          </span>
          <Collapsible.Trigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              className="ml-auto"
              aria-label="Collapse CPU cores"
            >
              <ChevronUp />
            </Button>
          </Collapsible.Trigger>
        </div>
        <Tabs.Root defaultValue="Cores">
          <Tabs.List
            aria-label="CPU details"
            className="mb-4 flex flex-wrap w-fit max-w-full gap-1 rounded-lg bg-muted p-1"
          >
            {["Overview", "Cores", "Temperature"].map((label) => (
              <Tabs.Trigger key={label} value={label} asChild>
                <Button
                  size="xs"
                  variant="ghost"
                  className="text-muted-foreground data-[state=active]:bg-background data-[state=active]:text-foreground"
                >
                  {label}
                </Button>
              </Tabs.Trigger>
            ))}
          </Tabs.List>
          <Tabs.Content value="Overview">
            <Overview cpu={cpu} />
          </Tabs.Content>
          <Tabs.Content value="Temperature">
            <Temperatures temperature={temperature} />
          </Tabs.Content>
          <Tabs.Content value="Cores">
            {values?.length ? (
              <div
                role="region"
                aria-label="Per-core CPU usage"
                tabIndex={0}
                className="grid max-h-[50dvh] grid-cols-1 gap-x-6 gap-y-3 overflow-y-auto rounded-sm pr-2 focus-visible:outline-2 focus-visible:outline-ring sm:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-6 min-[120rem]:grid-cols-8"
              >
                {values.map((usage, index) => {
                  const valid =
                    Number.isFinite(usage) && usage >= 0 && usage <= 100;
                  const label = "CPU " + index;
                  return (
                    <div
                      key={index}
                      className="flex min-w-0 items-center gap-2 text-xs tabular-nums"
                    >
                      <span className="w-14 shrink-0 text-muted-foreground">
                        {label}
                      </span>
                      {valid ? (
                        <Progress
                          aria-label={label}
                          value={usage}
                          className="h-1.5 bg-muted"
                          indicatorClassName={
                            usage >= 90
                              ? "bg-red-500"
                              : usage >= 75
                                ? "bg-yellow-500"
                                : "bg-blue-500"
                          }
                        />
                      ) : (
                        <div className="h-1.5 flex-1 rounded-full bg-muted" />
                      )}
                      <span className="w-12 shrink-0 text-right">
                        {valid ? usage.toFixed(1) + "%" : "—"}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                Per-core usage is unavailable for this machine.
              </p>
            )}
          </Tabs.Content>
        </Tabs.Root>
      </Card>
    </Collapsible.Content>
  );
}

function Overview({ cpu }: { cpu?: CPUInfo }) {
  const d = cpu?.details;
  const fields = {
    Model: d?.model,
    Architecture: d?.arch,
    Sockets: d?.sockets,
    "Physical cores": d?.physical,
    "Logical CPUs": cpu?.cores || undefined,
    "Frequency · CPU 0": d?.mhz ? d.mhz.toFixed(0) + " MHz" : undefined,
    "Cache · CPU 0": d?.caches?.join(", "),
  };
  const labels: Record<string, string> = {
    user: "User",
    system: "System",
    nice: "Nice",
    idle: "Idle",
    iowait: "I/O wait",
    irq: "IRQ",
    softirq: "Soft IRQ",
    steal: "Steal",
  };
  return (
    <div className="space-y-4 text-xs">
      <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {Object.entries(fields).map(([key, v]) => (
          <div
            key={key}
            className={
              key === "Model" || key.startsWith("Cache") ? "col-span-2" : ""
            }
          >
            <dt className="mb-1 text-muted-foreground">{key}</dt>
            <dd className="break-words">{v ?? "—"}</dd>
          </div>
        ))}
      </dl>
      <h3 className="border-t pt-3 font-medium">CPU time · last interval</h3>
      {d?.times ? (
        <dl className="grid grid-cols-1 gap-3 tabular-nums sm:grid-cols-2 lg:grid-cols-4">
          {Object.entries(labels).map(([key, label]) => {
            const value = d.times?.[key];
            return (
              <div key={key}>
                <div className="flex justify-between mb-1">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd>{value != null ? value.toFixed(1) + "%" : "—"}</dd>
                </div>
                <Progress
                  aria-label={label}
                  value={value ?? 0}
                  className="h-1"
                  indicatorClassName={
                    key === "idle" ? "bg-zinc-500" : "bg-blue-500"
                  }
                />
              </div>
            );
          })}
        </dl>
      ) : (
        <p className="text-muted-foreground">
          CPU time breakdown unavailable for this sample.
        </p>
      )}
    </div>
  );
}

function Temperatures({ temperature: t }: { temperature?: CPUTempInfo }) {
  const sensors = t?.sensors?.length
    ? t.sensors
    : t?.available
      ? [{ name: "Reported temperature", celsius: t.celsius }]
      : [];
  if (!sensors.length)
    return (
      <p className="text-xs text-muted-foreground">
        No CPU temperature sensors available on this machine.
      </p>
    );
  return (
    <dl className="grid max-h-[50dvh] overflow-y-auto gap-3 text-xs sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
      {sensors.map(({ name, celsius }, i) => (
        <div
          key={name + i}
          className="flex gap-2 justify-between border-b py-2"
        >
          <dt className="break-all text-muted-foreground">{name}</dt>
          <dd className="shrink-0 tabular-nums">{celsius.toFixed(1)} °C</dd>
        </div>
      ))}
    </dl>
  );
}
