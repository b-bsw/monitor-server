"use client";

import { Dialog } from "radix-ui";
import { History, Maximize2, X } from "lucide-react";
import { DashboardLink } from "@/components/DashboardLink";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { hostName, sourceLabel, status, type Machine } from "../machines/model";
import { PanelLabel } from "./PanelLabel";
import { names } from "./layoutModel";
import { CpuCoresPanel } from "./CpuCoresPanel";
import { DiskDetails } from "./DiskDetails";
import { MemoryDetails } from "./MemoryDetails";
import { hasHardware, historyHref, type HardwarePanel } from "./hardware";

export function HardwareDialog({
  node,
  panel,
}: {
  node: Machine;
  panel: HardwarePanel;
}) {
  if (!hasHardware(node, panel)) return null;
  const wide =
    panel === "cpu" &&
    (node.Local?.cpu.per_core?.length ??
      node.Hardware?.cpu_per_core_percent?.length ??
      0) >= 32;
  const title = names[panel] + " details";
  const host = node.Local?.host;
  const machine = host ? hostName(host) || node.Name : node.Name;
  return (
    <Dialog.Root>
      <Dialog.Trigger
        data-panel-trigger=""
        aria-label={title}
        className="absolute -inset-4 rounded-xl text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
      >
        <Maximize2 aria-hidden className="absolute top-4 right-4 size-3.5" />
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[1010] bg-black/75" />
        <Dialog.Content
          className={cn(
            "fixed top-1/2 left-1/2 z-[1011] flex max-h-[92dvh] w-[min(94vw,46rem)] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-hidden rounded-xl border border-white/15 bg-card p-4 text-foreground shadow-xl sm:p-6",
            wide && "lg:w-[min(94vw,68rem)]",
          )}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <Dialog.Title>
                <PanelLabel
                  panel={panel}
                  className="gap-2 text-base font-semibold text-foreground [&_svg]:size-4"
                >
                  {title}
                </PanelLabel>
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-xs text-muted-foreground">
                <bdi
                  className="inline-block max-w-full truncate align-bottom text-foreground"
                  title={machine}
                >
                  {machine}
                </bdi>
                {" · "}
                {status(node)}
                {" · "}
                {node.Local ? "Local" : "Beszel · " + sourceLabel(node)}
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Close details"
                className="pointer-coarse:size-10"
              >
                <X />
              </Button>
            </Dialog.Close>
          </div>
          {panel === "cpu" ? (
            <CpuCoresPanel node={node} />
          ) : panel === "memory" ? (
            <MemoryDetails node={node} />
          ) : (
            <DiskDetails node={node} />
          )}
          <div className="flex items-center justify-between gap-3 border-t pt-3">
            <span className="text-xs tabular-nums text-muted-foreground">
              Sampled{" "}
              {node.Updated ? (
                <time dateTime={new Date(node.Updated * 1000).toISOString()}>
                  {new Date(node.Updated * 1000).toLocaleTimeString()}
                </time>
              ) : (
                "—"
              )}
            </span>
            <Button
              asChild
              size="sm"
              variant="outline"
              className="pointer-coarse:min-h-10"
            >
              <DashboardLink href={historyHref(node, panel)}>
                <History aria-hidden />
                History
              </DashboardLink>
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
