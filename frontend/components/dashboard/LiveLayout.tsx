import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";

type Panels = {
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
  const pairedChecks = panels.ping && panels.health;
  const pairedWorkloads = panels.containers && panels.processes;

  return (
    <div className="grid grid-cols-1 items-stretch gap-4 sm:grid-cols-6">
      <Card className="sm:col-span-3 md:col-span-2">{panels.cpu}</Card>
      <Card className="sm:col-span-3 md:col-span-2">{panels.memory}</Card>
      <Card className="sm:col-span-6 md:col-span-2">{panels.uptime}</Card>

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
  );
}
