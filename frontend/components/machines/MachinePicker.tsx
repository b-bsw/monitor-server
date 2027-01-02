"use client";

import { useId, useState } from "react";
import { Popover } from "radix-ui";
import {
  Box,
  Check,
  ChevronDown,
  Monitor,
  LayoutGrid,
  Server,
  ServerCog,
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
  displayID,
  vmid,
  status,
  type Machine,
} from "./model";

function statusColor(state: string) {
  if (["up", "online", "running"].includes(state)) return "bg-emerald-400";
  if (["down", "offline", "error", "failed"].includes(state))
    return "bg-red-400";
  if (["stale", "partial", "paused", "waiting"].includes(state))
    return "bg-amber-400";
  return "bg-zinc-500";
}

function MachineIcon({
  node,
  trigger = false,
}: {
  node: Machine;
  trigger?: boolean;
}) {
  const Icon =
    node.Kind === "Host"
      ? ServerCog
      : node.Kind === "VM"
        ? Monitor
        : node.Kind === "LXC"
          ? Box
          : Server;
  return (
    <span aria-hidden className="relative shrink-0">
      <Icon className="size-4" />
      {trigger && (
        <span
          className={cn(
            "absolute -right-0.5 -bottom-0.5 size-2 rounded-full border border-card",
            statusColor(status(node)),
          )}
        />
      )}
    </span>
  );
}

function CurrentMark({ active }: { active: boolean }) {
  return (
    <Check
      aria-hidden
      className={cn("size-4 text-blue-400", !active && "invisible")}
    />
  );
}

const rowStyle =
  "min-h-10 rounded-lg gap-2 px-2.5 py-2 data-[selected=true]:bg-white/[0.07] aria-current:bg-blue-400/10 aria-current:data-[selected=true]:bg-blue-400/15 aria-current:[&_svg]:text-blue-400";

type Props = {
  machines: Machine[];
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  allowNone?: boolean;
  onAllMachines?: () => void;
  allSelected?: boolean;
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
  onAllMachines,
  allSelected,
  id,
}: Props) {
  const descriptionId = useId();
  const [open, setOpen] = useState(false);
  const current = machines.find((n) => n.ID === value);
  const groups = open ? machineGroups(machines) : [];
  // Disambiguate only machines whose visible name and type/number match.
  const labels = new Map<string, number>();
  const identity = (n: Machine) => machineName(n) + " · " + displayID(n);
  for (const node of machines) {
    const key = identity(node);
    labels.set(key, (labels.get(key) ?? 0) + 1);
  }
  const duplicate = (n: Machine) => (labels.get(identity(n)) ?? 0) > 1;
  const selectedLabel = current
    ? [identity(current), duplicate(current) && current.ID, status(current)]
        .filter(Boolean)
        .join(" · ")
    : value || placeholder;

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
          aria-haspopup="dialog"
          title={selectedLabel}
          aria-expanded={open}
          aria-label={label}
          aria-describedby={descriptionId}
          disabled={disabled}
          className={cn(
            "@container/picker group w-full min-w-0 justify-start rounded-lg border-input text-sm font-medium shadow-none dark:bg-card dark:hover:bg-secondary/60 data-[state=open]:border-blue-400/60 pointer-coarse:min-h-11",
            className,
          )}
        >
          {current ? (
            <>
              <MachineIcon node={current} trigger />
              <span dir="auto" className="min-w-0 truncate">
                {machineName(current)}
                {duplicate(current) && " · " + current.ID}
              </span>
              <Badge
                variant="secondary"
                className="ml-auto rounded-md px-1.5 py-0.5 font-normal text-muted-foreground @max-[10rem]/picker:hidden"
              >
                {current.Kind}
                {vmid(current) && (
                  <span className="font-mono text-foreground">
                    {vmid(current)}
                  </span>
                )}
              </Badge>
            </>
          ) : (
            <>
              {onAllMachines && (
                <LayoutGrid
                  aria-hidden
                  className="size-4 text-muted-foreground"
                />
              )}
              <span
                className={cn(
                  "mr-auto truncate",
                  !allSelected && "text-muted-foreground",
                )}
              >
                {value || placeholder}
              </span>
              {allSelected && (
                <span className="text-xs tabular-nums text-muted-foreground">
                  {machines.length}
                </span>
              )}
            </>
          )}
          <ChevronDown
            aria-hidden
            className="size-4 shrink-0 text-muted-foreground motion-safe:transition-transform group-data-[state=open]:rotate-180 @max-[10rem]/picker:ml-auto"
          />
        </Button>
      </Popover.Trigger>
      <span hidden id={descriptionId}>
        {selectedLabel}
      </span>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          collisionPadding={12}
          onOpenAutoFocus={(event) => {
            // Let touch users browse without the software keyboard covering the list.
            if (window.matchMedia("(pointer: coarse)").matches) {
              event.preventDefault();
              if (event.target instanceof HTMLElement)
                event.target.focus({ preventScroll: true });
            }
          }}
          aria-label={label}
          className="@container/options z-1000 w-[min(24rem,calc(100vw-1.5rem))] overflow-hidden rounded-xl border border-input bg-popover shadow-xl outline-none"
        >
          <Command
            loop
            defaultValue={allSelected ? "All machines" : current?.ID}
            label={label}
            className="h-auto max-h-(--radix-popover-content-available-height) rounded-none bg-popover [&_[data-slot=command-input-wrapper]]:h-11"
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
            <CommandInput
              placeholder="Search name, ID or type…"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
            />
            <CommandList className="min-h-0 max-h-[min(36rem,70dvh)] overscroll-contain p-1.5 [scrollbar-width:thin]">
              <CommandEmpty>No matching machines.</CommandEmpty>
              {onAllMachines && (
                <CommandItem
                  value="All machines"
                  keywords={["fleet", "overview", "ทุกเครื่อง"]}
                  onSelect={() => {
                    setOpen(false);
                    onAllMachines();
                  }}
                  aria-current={!!allSelected}
                  className={rowStyle}
                >
                  <LayoutGrid aria-hidden />
                  <span className="flex-1">All machines</span>
                  <Badge
                    variant="secondary"
                    className="rounded-md px-1.5 py-0 font-mono text-xs"
                  >
                    {machines.length}
                  </Badge>
                  <CurrentMark active={!!allSelected} />
                </CommandItem>
              )}
              {allowNone && (
                <CommandItem
                  value="No link"
                  onSelect={() => select("")}
                  aria-current={!value}
                  className={rowStyle}
                >
                  <span className="flex-1">No link</span>
                  <CurrentMark active={!value} />
                </CommandItem>
              )}
              {groups.map(({ heading, items }) => (
                <CommandGroup
                  key={heading}
                  heading={heading}
                  className="p-0 [&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider"
                >
                  {items.map((n) => {
                    const active = value === n.ID;
                    const state = status(n);
                    return (
                      <CommandItem
                        key={n.ID}
                        value={n.ID}
                        keywords={[state, ...machineKeywords(n)]}
                        onSelect={() => select(n.ID)}
                        aria-current={active}
                        className={cn(
                          rowStyle,
                          "@max-[16rem]/options:flex-wrap",
                        )}
                      >
                        <MachineIcon node={n} />
                        <span className="min-w-0 flex-1 @max-[16rem]/options:basis-3/4">
                          <bdi
                            title={n.Name}
                            className="line-clamp-2 wrap-anywhere"
                          >
                            {machineName(n)}
                          </bdi>
                          {duplicate(n) && (
                            <span className="block text-xs wrap-anywhere text-muted-foreground">
                              {n.ID}
                            </span>
                          )}
                        </span>
                        {vmid(n) && (
                          <Badge
                            variant="secondary"
                            className="rounded-md border-white/5 px-1.5 py-0 font-mono text-xs font-normal"
                          >
                            {vmid(n)}
                          </Badge>
                        )}
                        <span className="flex w-[4.75rem] shrink-0 items-center gap-1.5 text-xs capitalize text-muted-foreground @max-[16rem]/options:w-auto">
                          <span
                            aria-hidden
                            className={cn(
                              "size-1.5 shrink-0 rounded-full",
                              statusColor(state),
                            )}
                          />
                          {state}
                        </span>
                        <CurrentMark active={active} />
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
