import { DashboardLink } from "@/components/DashboardLink";
import {
  ArrowDown,
  ArrowUp,
  Bell,
  BellRing,
  Boxes,
  Clock3,
  Cpu,
  Ellipsis,
  HardDrive,
  History,
  Info,
  MemoryStick,
  Network,
  Timer,
  Thermometer,
  type LucideIcon,
} from "lucide-react";
import { DropdownMenu, Popover } from "radix-ui";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { formatBps } from "@/lib/format";
import { TemperatureValue } from "../dashboard/CpuTemperature";
import { temperatureHost } from "../dashboard/hardware";
import {
  status,
  sourceLabel,
  uptimeLabel,
  type Machine,
  type Overview,
} from "../machines/model";
import { hottestSensor, problem, usageColor } from "./inventory";

type Alerts = Overview["alerts"];

export function AlertList({ alerts }: { alerts: Alerts }) {
  if (!alerts.length)
    return <p className="text-muted-foreground">No active alerts</p>;
  return alerts.map((a) => (
    <p key={a.Key} className="wrap-anywhere text-amber-400">
      {a.Label}
      {!a.Flag &&
        ` · ${a.Value.toFixed(1)}${a.Unit ?? "%"} / ${a.Threshold.toFixed(1)}${a.Unit ?? "%"}`}
    </p>
  ));
}

const shortcuts = [
  ["Summary", "Details", Info],
  ["History", "History", History],
  ["Containers", "Containers", Boxes],
] as const;

function MachineActions({
  name,
  href,
  alerts,
  hasContainers,
}: {
  name: string;
  href: string;
  alerts: Alerts;
  hasContainers: boolean;
}) {
  return (
    <div className="absolute top-2 right-2 flex gap-1">
      <Popover.Root>
        <Popover.Trigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Alerts for ${name} (${alerts.length})`}
            title="Active alerts"
          >
            {alerts.length ? <BellRing className="text-amber-400" /> : <Bell />}
          </Button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            align="end"
            collisionPadding={12}
            sideOffset={6}
            aria-label={`Active alerts for ${name}`}
            className="z-50 max-h-(--radix-popover-content-available-height) w-72 max-w-[calc(100vw-1.5rem)] space-y-2 overflow-auto rounded-lg border bg-popover p-3 text-sm text-popover-foreground shadow-md"
          >
            <h3 className="font-medium wrap-anywhere">{name}</h3>
            <AlertList alerts={alerts} />
            <DashboardLink
              href="/dashboard?view=all&tab=Alerts"
              className="inline-block text-xs underline underline-offset-4"
            >
              All alerts
            </DashboardLink>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`More options for ${name}`}
            title="More options"
          >
            <Ellipsis className="size-5" />
          </Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="end"
            collisionPadding={8}
            sideOffset={6}
            className="z-50 min-w-40 rounded-md border bg-popover p-1 text-sm text-popover-foreground shadow-md"
          >
            {shortcuts.map(([tab, label, Icon]) =>
              tab === "Containers" && !hasContainers ? null : (
                <DropdownMenu.Item key={tab} asChild>
                  <DashboardLink
                    href={href + "&tab=" + tab}
                    className="flex items-center gap-2 rounded-sm px-2 py-2 outline-none data-highlighted:bg-accent"
                  >
                    <Icon className="size-4 text-muted-foreground" />
                    {label}
                  </DashboardLink>
                </DropdownMenu.Item>
              ),
            )}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </div>
  );
}

function Reading({
  icon: Icon,
  label,
  children,
}: {
  icon: LucideIcon;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-[6rem_minmax(0,1fr)] items-center gap-2">
      <dt className="flex items-center gap-2 text-muted-foreground">
        <Icon className="size-4" />
        {label}
      </dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}

const resources = [
  ["CPU", "CPU", Cpu],
  ["RAM", "Memory", MemoryStick],
  ["Disk", "Disk", HardDrive],
] as const;

function MachineCard({
  machine,
  alerts,
}: {
  machine: Machine;
  alerts: Alerts;
}) {
  const { ID, Name, Values, Docker, Updated } = machine;
  const href = "/dashboard?node=" + encodeURIComponent(ID);
  const state = status(machine);
  const hottest = hottestSensor(machine);
  const temperature = machine.Hardware?.cpu_details?.temperature_c;
  const issues = Docker.containers?.filter(problem).length ?? 0;
  const sampled = Updated ? new Date(Updated * 1000) : null;
  return (
    <Card className="relative overflow-hidden bg-white/[0.025] p-0 motion-safe:transition-colors hover:border-white/20">
      <DashboardLink
        href={href}
        aria-label={`${Name}, ${machine.Kind}, ${state}`}
        className="block h-full rounded-[inherit] outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <h2 className="flex min-h-12 items-center gap-2.5 border-b py-2 pr-22 pl-4 font-semibold">
          <span
            title={state}
            className={`size-2 shrink-0 rounded-full ${state === "online" ? "bg-emerald-400" : state === "down" ? "bg-red-400" : "bg-amber-400"}`}
          />
          <span className="line-clamp-2 wrap-anywhere" title={Name}>
            {Name}
          </span>
          {state === "online" ? (
            <span className="shrink-0 text-xs font-normal text-muted-foreground max-[370px]:hidden">
              {machine.Kind}
            </span>
          ) : (
            <span className="shrink-0 text-xs font-medium text-muted-foreground">
              {state}
            </span>
          )}
        </h2>
        <dl className="space-y-2.5 p-4 text-sm tabular-nums">
          {resources.map(([key, label, Icon]) => {
            const value = Values[key];
            return (
              <Reading key={key} icon={Icon} label={label}>
                {value == null ? (
                  "—"
                ) : (
                  <div className="flex items-center gap-2.5">
                    <span className="min-w-14 text-right">
                      {value.toFixed(key === "CPU" ? 2 : 1)}%
                    </span>
                    <Progress
                      className="h-3 bg-zinc-800"
                      indicatorClassName={usageColor(value)}
                      value={Math.max(0, Math.min(100, value))}
                      aria-label={label + " usage"}
                    />
                  </div>
                )}
              </Reading>
            );
          })}
          <Reading icon={Network} label="Network">
            <span className="flex flex-wrap gap-x-4 gap-y-1">
              <span className="flex items-center gap-1">
                <ArrowDown className="size-3.5 text-muted-foreground" />
                <span className="sr-only">Download </span>
                {formatBps(Values["RX B/s"])}
              </span>
              <span className="flex items-center gap-1">
                <ArrowUp className="size-3.5 text-muted-foreground" />
                <span className="sr-only">Upload </span>
                {formatBps(Values["TX B/s"])}
              </span>
            </span>
          </Reading>
          <Reading icon={Boxes} label="Docker">
            {Docker.containers == null ? (
              <span className="font-normal text-muted-foreground">
                {Docker.state === "not_reported"
                  ? "Not reported"
                  : Docker.state || "—"}
              </span>
            ) : (
              <>
                {Docker.containers.length}{" "}
                {Docker.containers.length === 1 ? "container" : "containers"}
                {issues > 0 && (
                  <span className="text-amber-400">
                    {" "}
                    · {issues} {issues === 1 ? "issue" : "issues"}
                  </span>
                )}
              </>
            )}
          </Reading>
          <Reading icon={Timer} label="Uptime">
            {uptimeLabel(machine)}
          </Reading>
          <Reading icon={Clock3} label={sourceLabel(machine)}>
            {sampled ? (
              <time
                dateTime={sampled.toISOString()}
                title={sampled.toLocaleString()}
              >
                {sampled.toLocaleTimeString("en-GB")}
              </time>
            ) : (
              "—"
            )}
          </Reading>
          {temperature != null && (
            <Reading icon={Thermometer} label="CPU temp">
              <TemperatureValue
                value={temperature}
                host={temperatureHost(machine)}
              />
            </Reading>
          )}
          {hottest != null && hottest !== temperature && (
            <Reading icon={Thermometer} label="Hottest">
              {hottest} °C
            </Reading>
          )}
        </dl>
      </DashboardLink>
      <MachineActions
        name={Name}
        href={href}
        alerts={alerts}
        hasContainers={Docker.containers != null}
      />
    </Card>
  );
}

export function MachineGrid({
  machines,
  alerts,
}: {
  machines: Machine[];
  alerts: Map<string, Alerts>;
}) {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
      {machines.map((machine) => (
        <MachineCard
          key={machine.ID}
          machine={machine}
          alerts={alerts.get(machine.ID) ?? []}
        />
      ))}
    </div>
  );
}
