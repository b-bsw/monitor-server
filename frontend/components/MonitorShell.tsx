"use client";
import { CommandPalette } from "./CommandPalette";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";

import { useRouter } from "next/navigation";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { Header } from "@/components/Header";
import { useData } from "@/hooks/useData";

type MachineChoice = {
  ID: string;
  Name: string;
  Status: string;
  Values: Record<string, number>;
};
type ShellProps = ComponentProps<typeof Header> & {
  id?: string;
  active: string;
  children: ReactNode;
};

function MachineBar({ id, active }: { id: string; active: string }) {
  const router = useRouter();
  const { data: nodes, error } = useData<MachineChoice[]>("/api/nodes", 15000);
  const current = nodes?.find((n) => n.ID === id);
  const local = nodes?.find((n) => n.ID === "local");
  const machine = "/dashboard?node=" + encodeURIComponent(id);
  const links = [
    ["Live", machine],
    ["Details", machine + "&tab=Summary"],
    ["History", machine + "&tab=History"],
    ...(current?.Values.Ports != null
      ? [["Ports", machine + "&tab=Ports"]]
      : []),
    ...(current?.Values.Containers != null
      ? [["Containers", machine + "&tab=Containers"]]
      : []),
    ["All machines", machine + "&view=all"],
    ["Alerts", machine + "&view=all&tab=Alerts"],
  ];
  return (
    <nav aria-label="Machines" className="w-full shrink-0 pt-4">
      <div className="flex flex-col gap-2 md:flex-row md:items-center md:gap-3">
        <Select
          value={active === "Settings" ? "" : id}
          onValueChange={(value) => {
            if (!value) return;
            const next = "/dashboard?node=" + encodeURIComponent(value);
            router.push(
              next +
                (active === "History"
                  ? "&tab=History"
                  : active === "Details"
                    ? "&tab=Summary"
                    : ""),
            );
          }}
        >
          <SelectTrigger
            aria-label="Select machine"
            className="md:w-52 lg:w-64"
          >
            <SelectValue placeholder="Select machine" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="local">
              Local{local?.Name ? " · " + local.Name : ""}
            </SelectItem>
            {!current && id !== "local" && (
              <SelectItem value={id}>{id}</SelectItem>
            )}
            {nodes
              ?.filter((n) => n.ID && n.ID !== "local")
              .map((n) => (
                <SelectItem value={n.ID} key={n.ID}>
                  {n.Name} · {n.ID} · {n.Status}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          {links.map(([name, href]) => (
            <Button
              asChild
              variant={active === name ? "secondary" : "ghost"}
              size="sm"
              className="text-xs max-sm:px-2"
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
          <CommandPalette id={id} />
        </div>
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
    <div className="flex h-dvh flex-col overflow-hidden bg-background text-zinc-100">
      <Header {...header} />
      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 sm:px-6 scrollbar-hide">
        <MachineBar id={id} active={active} />
        <div className="monitor-content flex-auto">{children}</div>
      </main>
    </div>
  );
}
