"use client";
import {
  Activity,
  Bell,
  Boxes,
  History,
  Info,
  LayoutGrid,
  type LucideIcon,
} from "lucide-react";
import { CommandPalette } from "./CommandPalette";
import { Button } from "@/components/ui/button";
import { MachinePicker } from "./machines/MachinePicker";
import { useMachines } from "./machines/MachineProvider";

import { useMonitorNavigation } from "@/hooks/useMonitorNavigation";
import { DashboardLink } from "@/components/DashboardLink";
import type { ComponentProps, ReactNode } from "react";
import { Header } from "@/components/Header";
type ShellProps = ComponentProps<typeof Header> & {
  id?: string;
  active: string;
  children: ReactNode;
};

const sectionIcons: Record<string, LucideIcon> = {
  Live: Activity,
  Details: Info,
  History,
  Containers: Boxes,
  "All machines": LayoutGrid,
  Alerts: Bell,
};
function MachineBar({ id, active }: { id: string; active: string }) {
  const navigate = useMonitorNavigation();
  const { machines, error, primary, overview } = useMachines();
  const current = machines.find((n) => n.ID === (id || primary));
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
  const machine = "/dashboard?node=" + encodeURIComponent(current?.ID ?? "");
  const allMachines = machine + "&view=all";
  const links = [
    ...(current
      ? [
          ["Live", machine],
          ["Details", machine + "&tab=Summary"],
          ["History", machine + "&tab=History"],
          ...(current.Docker.containers
            ? [["Containers", machine + "&tab=Containers"]]
            : []),
        ]
      : []),
    ...(overview?.configured ? [["All machines", allMachines]] : []),
    ["Alerts", machine + "&view=all&tab=Alerts"],
  ];
  return (
    <nav aria-label="Machines" className="w-full shrink-0 pt-4">
      <div className="flex flex-wrap items-center gap-2 xl:gap-3">
        {overview?.configured && (
          <MachinePicker
            label="Select machine"
            className="h-[42px] rounded-xl max-md:flex-1 md:w-56 xl:w-64"
            value={
              ["Settings", "All machines", "Alerts"].includes(active)
                ? ""
                : (current?.ID ?? "")
            }
            machines={machines}
            placeholder={
              active === "Settings" ? "Select machine" : "All machines"
            }
            onChange={select}
            onAllMachines={() => navigate(allMachines)}
            allSelected={active === "All machines"}
          />
        )}
        <div
          className={`monitor-tabs min-w-0 max-sm:[&>a]:flex-1 ${overview?.configured ? "max-lg:order-last max-lg:basis-full max-sm:[&>a]:basis-1/4" : "max-sm:flex-1"}`}
        >
          {links.map(([name, href]) => {
            const Icon = sectionIcons[name];
            return (
              <Button
                asChild
                variant={active === name ? "secondary" : "ghost"}
                size="sm"
                className="text-[13px] max-sm:px-1 max-sm:has-[>svg]:px-1 max-sm:text-xs pointer-coarse:min-h-11 lg:max-xl:px-2"
                key={name}
              >
                <DashboardLink
                  aria-current={active === name ? "page" : undefined}
                  href={href}
                >
                  {Icon && (
                    <Icon
                      aria-hidden
                      className="max-sm:hidden lg:max-xl:hidden"
                    />
                  )}
                  {name}
                </DashboardLink>
              </Button>
            );
          })}
        </div>
        <CommandPalette id={current?.ID ?? ""} />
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
  id = "",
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
