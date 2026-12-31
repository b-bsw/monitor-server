import type { ReactNode } from "react";
import { Tabs } from "radix-ui";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { formatBytes } from "@/lib/format";
import type { Capacity } from "../machines/model";
import { validPercent } from "./hardware";

export function DetailTabs({
  label,
  initial = "Overview",
  tabs,
}: {
  label: string;
  initial?: string;
  tabs: Record<string, ReactNode>;
}) {
  return (
    <Tabs.Root defaultValue={initial} className="flex min-h-0 flex-col gap-4">
      <Tabs.List
        aria-label={label}
        className="flex w-fit max-w-full shrink-0 flex-wrap gap-1 rounded-lg bg-muted p-1"
      >
        {Object.keys(tabs).map((name) => (
          <Tabs.Trigger key={name} value={name} asChild>
            <Button
              size="xs"
              variant="ghost"
              className="text-muted-foreground pointer-coarse:min-h-9 data-[state=active]:bg-background data-[state=active]:text-foreground"
            >
              {name}
            </Button>
          </Tabs.Trigger>
        ))}
      </Tabs.List>
      {Object.entries(tabs).map(([name, body]) => (
        <Tabs.Content
          key={name}
          value={name}
          className="@container max-h-[55dvh] overflow-y-auto rounded-sm text-xs tabular-nums focus-visible:outline-2 focus-visible:outline-ring"
        >
          {body}
        </Tabs.Content>
      ))}
    </Tabs.Root>
  );
}

export function UsageMeter({
  label,
  value,
  color = "bg-blue-500",
  warn = true,
}: {
  label: string;
  value?: number | null;
  warn?: boolean;
  color?: string;
}) {
  const valid = validPercent(value);
  return (
    <div className="flex min-w-0 items-center gap-2 text-xs tabular-nums">
      <span className="min-w-12 max-w-1/2 shrink-0 wrap-anywhere text-muted-foreground">
        {label}
      </span>
      {valid ? (
        <Progress
          aria-label={label}
          value={value}
          className="h-1.5 bg-muted"
          indicatorClassName={
            warn && value > 90
              ? "bg-red-500"
              : warn && value > 75
                ? "bg-yellow-500"
                : color
          }
        />
      ) : (
        <div className="h-1.5 flex-1 rounded-full bg-muted" />
      )}
      <span className="w-12 shrink-0 text-right">
        {valid ? value.toFixed(1) + "%" : "—"}
      </span>
    </div>
  );
}

export function ReadingGrid({ fields }: { fields: Record<string, ReactNode> }) {
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {Object.entries(fields).map(([label, value]) => (
        <div key={label}>
          <dt className="mb-1 text-muted-foreground">{label}</dt>
          <dd className="wrap-anywhere">{value ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

export function CapacityReading({
  data,
  label,
  color,
}: {
  data: Capacity;
  label: string;
  color?: string;
}) {
  const fields: Record<string, number | undefined> = {
    Used: data.used_bytes,
    ...(data.remaining_bytes != null
      ? { Remaining: data.remaining_bytes }
      : { Free: data.free_bytes }),
    ...(data.available_bytes != null && { Available: data.available_bytes }),
    Total: data.total_bytes,
  };
  return (
    <div className="space-y-3">
      <UsageMeter label={label} value={data.used_percent} color={color} />
      <dl
        className={
          data.available_bytes != null
            ? "grid grid-cols-2 gap-2 sm:grid-cols-4"
            : "grid grid-cols-3 gap-2"
        }
      >
        {Object.entries(fields).map(([name, bytes]) => (
          <div key={name}>
            <dt className="mb-1 text-muted-foreground">{name}</dt>
            <dd className="text-sm">
              {bytes != null ? formatBytes(bytes, 2) : "—"}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
