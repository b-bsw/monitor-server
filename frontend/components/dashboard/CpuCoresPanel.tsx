"use client";

import { Collapsible } from "radix-ui";
import { ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";

export function CpuCoresPanel({ values }: { values?: number[] }) {
  return (
    <Collapsible.Content asChild>
      <Card className="col-span-full max-sm:order-first motion-safe:data-[state=open]:animate-in motion-safe:data-[state=closed]:animate-out fade-in-0 fade-out-0 duration-150">
        <div className="flex items-center gap-2 mb-3">
          <h2 className="text-sm font-medium">CPU cores</h2>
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
      </Card>
    </Collapsible.Content>
  );
}
