"use client";

import { useEffect, useRef } from "react";
import { ChevronUp, History } from "lucide-react";
import { DashboardLink } from "@/components/DashboardLink";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { hostName, sourceLabel, status, type Machine } from "../machines/model";
import { PanelLabel } from "./PanelLabel";
import { names } from "./layoutModel";
import { CpuCoresPanel } from "./CpuCoresPanel";
import { DiskDetails } from "./DiskDetails";
import { MemoryDetails } from "./MemoryDetails";
import { historyHref, type HardwarePanel } from "./hardware";

export function HardwareDetails({
  node,
  panel,
  onCollapse,
}: {
  node: Machine;
  panel: HardwarePanel;
  onCollapse: () => void;
}) {
  const heading = useRef<HTMLDivElement>(null);
  const title = names[panel] + " details";
  const host = node.Local?.host;
  const machine = host ? hostName(host) || node.Name : node.Name;
  const inventoryTime = node.Hardware?.inventory?.sampled_at;
  const sampled = node.Updated ? new Date(node.Updated * 1000) : null;

  // Reveal the first readings when the card is near the bottom of the screen.
  useEffect(() => {
    heading.current?.scrollIntoView({ block: "nearest" });
  }, []);

  return (
    <Card
      id={panel + "-details"}
      role="region"
      aria-labelledby={panel + "-heading"}
      className="col-span-full space-y-4"
      onKeyDown={(event) => {
        if (event.key === "Escape" && !event.defaultPrevented) {
          event.preventDefault();
          onCollapse();
        }
      }}
    >
      <div
        ref={heading}
        className="flex scroll-mb-[min(14rem,45dvh)] flex-wrap items-center gap-x-4 gap-y-2"
      >
        <h2
          id={panel + "-heading"}
          className="mr-auto text-sm font-medium sm:mr-0"
        >
          <PanelLabel panel={panel} className="text-sm text-inherit">
            {title}
          </PanelLabel>
        </h2>
        <div className="order-last flex w-full min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground sm:order-none sm:w-auto sm:flex-1">
          <bdi className="min-w-0 truncate" title={machine}>
            {machine}
          </bdi>
          <span>
            · {status(node)} ·{" "}
            {node.Local ? "Local" : "Beszel · " + sourceLabel(node)}
          </span>
          {sampled && (
            <time className="tabular-nums" dateTime={sampled.toISOString()}>
              · {sampled.toLocaleTimeString()}
            </time>
          )}
          {inventoryTime && (
            <time className="tabular-nums" dateTime={inventoryTime}>
              · Inventory {new Date(inventoryTime).toLocaleTimeString()}
            </time>
          )}
        </div>
        <div className="flex items-center gap-1">
          <Button
            asChild
            size="sm"
            variant="outline"
            className="text-xs pointer-coarse:min-h-10"
          >
            <DashboardLink href={historyHref(node, panel)}>
              <History aria-hidden />
              History
            </DashboardLink>
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={"Collapse " + title}
            className="pointer-coarse:size-10"
            onClick={onCollapse}
          >
            <ChevronUp aria-hidden />
          </Button>
        </div>
      </div>
      {panel === "cpu" ? (
        <CpuCoresPanel node={node} />
      ) : panel === "memory" ? (
        <MemoryDetails node={node} />
      ) : (
        <DiskDetails node={node} />
      )}
    </Card>
  );
}
