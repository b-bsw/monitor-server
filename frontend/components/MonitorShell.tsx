"use client";
import { CommandPalette } from "./CommandPalette";
import { Button } from "@/components/ui/button";
import { MachinePicker } from "./machines/MachinePicker";
import { useMachines } from "./machines/MachineProvider";
import { navigation } from "./machines/model";
import { useMonitorNavigation } from "@/hooks/useMonitorNavigation";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { Header } from "@/components/Header";
type ShellProps = ComponentProps<typeof Header> & {
  id?: string;
  active: string;
  children: ReactNode;
};

function MachineBar({ id, active }: { id: string; active: string }) {
  const navigate = useMonitorNavigation();
  const { machines, local, error, settings } = useMachines();
  const current = machines.find((n) => n.ID === id);
  const { linked, choices } = navigation(machines, settings.local_target);
  const paired = linked && (id === "local" || id === linked.ID);
  const select = (target: string) => {
    const next = "/dashboard?node=" + encodeURIComponent(target);
    navigate(
      next +
        (active === "History"
          ? "&tab=History"
          : active === "Details"
            ? "&tab=Summary"
            : ""),
    );
  };
  const machine = "/dashboard?node=" + encodeURIComponent(id);
  const links = [
    ["Live", machine],
    ["Details", machine + "&tab=Summary"],
    ["History", machine + "&tab=History"],
    ...(current?.Values?.Ports != null
      ? [["Ports", machine + "&tab=Ports"]]
      : []),
    ...(current?.Values?.Containers != null
      ? [["Containers", machine + "&tab=Containers"]]
      : []),
    ["All machines", machine + "&view=all"],
    ["Alerts", machine + "&view=all&tab=Alerts"],
  ];
  return (
    <nav aria-label="Machines" className="w-full shrink-0 pt-4">
      <div className="flex flex-wrap items-center gap-2 lg:gap-3">
        <MachinePicker
          label="Select machine"
          className="max-md:flex-1 md:w-56 lg:w-64"
          value={active === "Settings" ? "" : paired ? linked.ID : id}
          machines={choices}
          local={local}
          linked={linked?.ID}
          onChange={select}
        />
        {paired && !["Settings", "All machines", "Alerts"].includes(active) && (
          <div
            role="group"
            aria-label="Machine source"
            className="flex shrink-0 gap-1 rounded-lg border p-0.5 max-md:order-1 max-md:w-full"
          >
            {["local", linked.ID].map((source) => (
              <Button
                size="xs"
                key={source}
                variant={source === id ? "secondary" : "ghost"}
                className="max-md:flex-1 pointer-coarse:min-h-10"
                aria-pressed={source === id}
                onClick={() => select(source)}
              >
                {source === "local" ? "Local" : "Proxmox"}
              </Button>
            ))}
          </div>
        )}
        <div className="flex min-w-0 flex-wrap items-center gap-2 max-lg:order-last max-lg:basis-full lg:flex-1 lg:basis-80">
          {links.map(([name, href]) => (
            <Button
              asChild
              variant={active === name ? "secondary" : "ghost"}
              size="sm"
              className="text-xs max-sm:px-2 pointer-coarse:min-h-11"
              key={name}
            >
              <Link
                aria-current={active === name ? "page" : undefined}
                href={href}
              >
                {name}
              </Link>
            </Button>
          ))}
        </div>
        <CommandPalette id={id} />
      </div>
      {error && (
        <p role="status" className="mt-1 text-xs text-amber-400">
          Inventory unavailable
        </p>
      )}
    </nav>
  );
}

export function MonitorShell({
  id = "local",
  active,
  children,
  ...header
}: ShellProps) {
  return (
    <div className="flex h-dvh flex-col overflow-clip bg-background text-zinc-100">
      <Header {...header} />
      {/* Let scrolled content pass behind the glass while reserving the header's full height. */}
      <main className="relative -mt-12 flex min-h-0 flex-1 scroll-pt-12 flex-col overflow-y-auto px-4 pt-12 sm:px-6 scrollbar-hide">
        <MachineBar id={id} active={active} />
        <div className="monitor-content flex-auto">{children}</div>
      </main>
    </div>
  );
}
