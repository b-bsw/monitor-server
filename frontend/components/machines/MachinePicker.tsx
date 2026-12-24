"use client";

import { useId, useState } from "react";
import { Popover } from "radix-ui";
import {
  Box,
  Check,
  ChevronDown,
  Monitor,
  Server,
  ServerCog,
  Laptop,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Command,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
} from "@/components/ui/command";
import { cn } from "@/lib/utils";
import {
  machineGroups,
  machineKeywords,
  machineName,
  kindLabel,
  vmid,
  type Machine,
} from "./model";

function MachineIcon({ node }: { node: Machine }) {
  const Icon =
    node.ID === "local"
      ? Laptop
      : node.Kind === "node"
        ? ServerCog
        : node.Kind === "qemu"
          ? Monitor
          : node.Kind === "lxc"
            ? Box
            : Server;
  return <Icon aria-hidden className="size-4 shrink-0 text-zinc-400" />;
}

function Status({ status }: { status: string }) {
  if (!status) return null;
  const color = ["online", "running"].includes(status)
    ? "bg-emerald-400"
    : ["offline", "error", "failed"].includes(status)
      ? "bg-red-400"
      : ["stale", "paused", "waiting"].includes(status)
        ? "bg-amber-400"
        : "bg-zinc-500";
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 text-xs capitalize text-zinc-400">
      <span aria-hidden className={cn("size-1.5 rounded-full", color)} />
      {status}
    </span>
  );
}

type Props = {
  machines: Machine[];
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  allowNone?: boolean;
  linked?: string;
  local?: Machine;
  id?: string;
};

export function MachinePicker({
  machines,
  value,
  onChange,
  label,
  placeholder = "Select machine",
  className,
  disabled,
  allowNone,
  linked,
  local,
  id,
}: Props) {
  const descriptionId = useId();
  const [open, setOpen] = useState(false);
  const current = machines.find((n) => n.ID === value);
  const groups = open ? machineGroups(machines) : [];
  const multiHost = machines.filter((n) => n.Kind === "node").length > 1;
  const duplicate =
    current &&
    machines.some(
      (n) =>
        n.ID !== current.ID &&
        machineName(n) === machineName(current) &&
        kindLabel(n) === kindLabel(current) &&
        vmid(n) === vmid(current),
    );
  function select(id: string) {
    setOpen(false);
    onChange(id);
  }
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <Button
          type="button"
          id={id}
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-label={label}
          aria-describedby={descriptionId}
          disabled={disabled}
          className={cn(
            "@container/picker w-full min-w-0 justify-start font-normal text-sm pointer-coarse:min-h-11 max-[18rem]:gap-1 max-[18rem]:has-[>svg]:px-1.5",
            className,
          )}
        >
          {current ? (
            <>
              <span className="shrink-0 @max-[10rem]/picker:hidden">
                <MachineIcon node={current} />
              </span>
              <span className="min-w-0 truncate">
                {duplicate && current.Cluster ? current.Cluster + " · " : ""}
                {machineName(current)}
              </span>
              <span className="ml-auto flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground @max-[10rem]/picker:hidden">
                {kindLabel(current)}
                {vmid(current) && (
                  <Badge
                    variant="secondary"
                    className="rounded px-1.5 py-0 font-mono text-xs"
                  >
                    {vmid(current)}
                  </Badge>
                )}
              </span>
            </>
          ) : (
            <span className="mr-auto truncate text-muted-foreground">
              {value || placeholder}
            </span>
          )}
          <ChevronDown className="size-4 shrink-0 text-muted-foreground @max-[10rem]/picker:ml-auto" />
        </Button>
      </Popover.Trigger>
      <span hidden id={descriptionId}>
        {current
          ? [machineName(current), kindLabel(current), vmid(current)]
              .filter(Boolean)
              .join(" · ")
          : value || placeholder}
      </span>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          collisionPadding={10}
          aria-label={label}
          className="@container/options z-998 w-[min(24rem,calc(100vw-1.5rem))] overflow-hidden rounded-xl border border-zinc-800 shadow-xl"
        >
          <Command
            loop
            defaultValue={current?.ID}
            label={label}
            className="h-auto backdrop-blur-lg backdrop-saturate-0 supports-backdrop-filter:bg-black/5 max-h-(--radix-popover-content-available-height"
            filter={(id, query, keywords) => {
              const text = [id, ...(keywords ?? [])].join(" ").toLowerCase();
              return query
                .trim()
                .toLowerCase()
                .split(/\s+/)
                .every((word) => text.includes(word))
                ? 1
                : 0;
            }}
          >
            <CommandInput placeholder="Search name, IP or VMID…" />
            <CommandList className="min-h-0 max-h-[min(36rem,70dvh)] p-1">
              <CommandEmpty>No matching machines.</CommandEmpty>
              {allowNone && (
                <CommandItem
                  value="No link"
                  onSelect={() => select("")}
                  className="h-9 cursor-pointer"
                >
                  No link {!value && <Check className="ml-auto" />}
                </CommandItem>
              )}
              {groups.map(({ heading, items }) => (
                <CommandGroup
                  key={heading}
                  heading={heading}
                  className="border-t border-white/8 first:border-0 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider"
                >
                  {items.map((n) => {
                    const paired = linked === n.ID;
                    const active = value === n.ID;
                    const secondary = [
                      paired && "Local",
                      multiHost && vmid(n) && n.Parent,
                      n.LocalIPs?.[0] ?? (paired && local?.LocalIPs?.[0]),
                    ].filter((item): item is string => !!item);
                    return (
                      <CommandItem
                        key={n.ID}
                        value={n.ID}
                        keywords={[
                          heading,
                          ...machineKeywords(n),
                          ...(paired && local ? machineKeywords(local) : []),
                        ]}
                        onSelect={() => select(n.ID)}
                        className="min-h-10 cursor-pointer gap-2 rounded-md px-2 py-2 max-[380px]:gap-1.5 @max-[16rem]/options:flex-wrap"
                      >
                        <span className="shrink-0 @max-[16rem]/options:hidden">
                          <MachineIcon node={n} />
                        </span>
                        <span className="min-w-0 flex-1 @max-[16rem]/options:basis-full">
                          <span className="line-clamp-2 wrap-anywhere">
                            {machineName(n)}
                          </span>
                          {secondary.length > 0 && (
                            <span className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
                              {secondary.map((item, index) => (
                                <span
                                  className="max-w-full truncate"
                                  key={index}
                                >
                                  {item}
                                </span>
                              ))}
                            </span>
                          )}
                        </span>
                        {vmid(n) && (
                          <Badge
                            variant="secondary"
                            className="rounded px-1.5 py-0 text-xs font-mono"
                          >
                            {vmid(n)}
                          </Badge>
                        )}
                        <span className="w-[4.75rem] shrink-0 @max-[16rem]/options:w-auto">
                          <Status status={n.Status} />
                        </span>
                        <Check
                          className={cn(
                            "size-3.5 text-white @max-[16rem]/options:ml-auto",
                            !active && "invisible",
                          )}
                          aria-hidden
                        />
                        {active && (
                          <span className="sr-only">Current machine</span>
                        )}
                      </CommandItem>
                    );
                  })}
                </CommandGroup>
              ))}
            </CommandList>
          </Command>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
