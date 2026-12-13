"use client";
import { useEffect, useState, type ReactNode } from "react";
import { Collapsible } from "radix-ui";
import { ChevronDown } from "lucide-react";
import { CpuCoresPanel } from "./CpuCoresPanel";
import { Card } from "@/components/ui/card";

type Panels = {
  machineId: string;
  perCore?: number[];
  cpu: ReactNode;
  memory: ReactNode;
  uptime: ReactNode;
  network: ReactNode;
  disk: ReactNode;
  ping?: ReactNode;
  health?: ReactNode;
  containers?: ReactNode;
  processes?: ReactNode;
  footer: ReactNode;
};

// Each grid row takes its height from its tallest card.
export function LiveLayout(panels: Panels) {
  const storageKey = "monitor:cpu-cores:" + panels.machineId;
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    try {
      // Restore browser preferences only after hydration.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setExpanded(localStorage.getItem(storageKey) === "open");
    } catch {
      // Storage can be blocked in private browsing.
    }
  }, [storageKey]);

  function toggle(open: boolean) {
    setExpanded(open);
    try {
      localStorage.setItem(storageKey, open ? "open" : "closed");
    } catch {
      // The control still works for this visit.
    }
  }
  const pairedChecks = panels.ping && panels.health;
  const pairedWorkloads = panels.containers && panels.processes;

  return (
    <Collapsible.Root asChild open={expanded} onOpenChange={toggle}>
      <div className="grid grid-cols-1 items-stretch gap-4 sm:grid-cols-6">
        <Card className="relative max-sm:order-first sm:col-span-3 md:col-span-2 hover:border-white/20 transition-colors">
          {panels.cpu}
          <Collapsible.Trigger
            aria-label="CPU cores"
            className="absolute inset-0 rounded-xl text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          >
            <ChevronDown
              aria-hidden="true"
              className={`absolute top-4 right-4 size-4 motion-safe:transition-transform ${expanded ? "rotate-180" : ""}`}
            />
          </Collapsible.Trigger>
        </Card>
        <Card className="sm:col-span-3 md:col-span-2">{panels.memory}</Card>
        <Card className="sm:col-span-6 md:col-span-2">{panels.uptime}</Card>
        <CpuCoresPanel
          values={Array.isArray(panels.perCore) ? panels.perCore : undefined}
        />

        <Card className="sm:col-span-3">{panels.network}</Card>
        <Card className="sm:col-span-3">{panels.disk}</Card>

        {panels.ping && (
          <Card className={pairedChecks ? "sm:col-span-3" : "sm:col-span-6"}>
            {panels.ping}
          </Card>
        )}
        {panels.health && (
          <Card className={pairedChecks ? "sm:col-span-3" : "sm:col-span-6"}>
            {panels.health}
          </Card>
        )}

        {panels.containers && (
          <Card className={pairedWorkloads ? "sm:col-span-2" : "sm:col-span-6"}>
            {panels.containers}
          </Card>
        )}
        {panels.processes && (
          <Card className={pairedWorkloads ? "sm:col-span-4" : "sm:col-span-6"}>
            {panels.processes}
          </Card>
        )}
        <Card className="sm:col-span-6">{panels.footer}</Card>
      </div>
    </Collapsible.Root>
  );
}
