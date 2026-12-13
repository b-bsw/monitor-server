"use client";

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

export function Card({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={`monitor-card p-4 ${className}`}>{children}</div>;
}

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
    <nav
      aria-label="Machines"
      className="shrink-0 mx-auto w-full max-w-5xl px-4 pt-4"
    >
      <div className="flex flex-col gap-2 md:flex-row md:items-center md:gap-3">
        <select
          aria-label="Select machine"
          value={id}
          className="monitor-field w-full truncate md:w-52 lg:w-64"
          onChange={(e) => {
            const next =
              "/dashboard?node=" + encodeURIComponent(e.target.value);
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
          <option value="local">
            Local{local?.Name ? " · " + local.Name : ""}
          </option>
          {!current && id !== "local" && <option value={id}>{id}</option>}
          {nodes
            ?.filter((n) => n.ID !== "local")
            .map((n) => (
              <option value={n.ID} key={n.ID}>
                {n.Name} · {n.ID} · {n.Status}
              </option>
            ))}
        </select>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          {links.map(([name, href]) => (
            <Link
              key={name}
              className="monitor-tab max-sm:px-2"
              aria-current={active === name ? "page" : undefined}
              href={href}
            >
              {name}
            </Link>
          ))}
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
    <div className="flex h-dvh flex-col overflow-hidden bg-black text-zinc-100">
      <Header {...header} />
      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto scrollbar-hide">
        <MachineBar id={id} active={active} />
        <div className="monitor-content flex-auto">{children}</div>
      </main>
    </div>
  );
}
