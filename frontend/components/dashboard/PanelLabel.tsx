import type { ReactNode } from "react";
import {
  Clock3,
  Server,
  ListTree,
  Thermometer,
  Container,
  Cpu,
  Gauge,
  HardDrive,
  HeartPulse,
  MemoryStick,
  Network,
  Radio,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { names, type PanelId } from "./layoutModel";

const icons = {
  uptime: Clock3,
  machine: Server,
  processes: ListTree,
  temperature: Thermometer,
  cpu: Cpu,
  memory: MemoryStick,
  network: Network,
  power: Zap,

  containers: Container,
  health: HeartPulse,
  disk: HardDrive,
  ping: Radio,
  footer: Gauge,
} satisfies Record<PanelId, LucideIcon>;

export function PanelLabel({
  panel,
  children,
  className,
}: {
  panel: PanelId;
  children?: ReactNode;
  className?: string;
}) {
  const Icon = icons[panel];
  return (
    <span
      className={cn(
        "flex min-w-0 items-center gap-2 text-[13px] font-medium text-zinc-300",
        className,
      )}
    >
      <Icon
        aria-hidden="true"
        data-slot="panel-icon"
        className={cn(
          "size-4 shrink-0 text-muted-foreground",
          panel === "power" && "text-amber-400",
        )}
      />
      {children ?? names[panel]}
    </span>
  );
}

export function UnavailablePanel({ panel }: { panel: PanelId }) {
  return (
    <PanelLabel panel={panel} className="self-start">
      {names[panel]} · unavailable
    </PanelLabel>
  );
}
