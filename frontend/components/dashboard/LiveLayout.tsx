"use client";
import { useState, useSyncExternalStore, type ReactNode } from "react";

import { ChevronDown } from "lucide-react";
import { NetworkDetails } from "./NetworkDetails";
import { useData } from "@/hooks/useData";
import { PowerDetails, PowerPanel, type PowerReading } from "./PowerPanel";
import type { NetworkInfo } from "@/types";
import type { Machine } from "../machines/model";
import { HardwareDialog } from "./HardwareDialog";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
} from "@dnd-kit/sortable";
import {
  arrange,
  cardsOf,
  names,
  screen,
  subscribe,
  type PanelId,
} from "./layoutModel";
import { UnavailablePanel } from "./PanelLabel";
import { LayoutEditor, LayoutTile } from "./LayoutEditor";
import { useDashboardLayout } from "./useDashboardLayout";

type Panels = {
  tv?: boolean;
  node: Machine;
  temperature?: ReactNode;
  cpu?: ReactNode;
  memory?: ReactNode;
  uptime?: ReactNode;
  machine?: ReactNode;
  network?: ReactNode;
  interfaces?: NetworkInfo[];
  disk?: ReactNode;
  ping?: ReactNode;
  health?: ReactNode;
  containers?: ReactNode;
  processes?: ReactNode;
  footer?: ReactNode;
};

type PowerResponse = PowerReading | { assigned: false };
function powerInterval(data?: PowerResponse) {
  return data?.assigned ? 1000 : 15000;
}

// Each grid row takes its height from its tallest card.
export function LiveLayout(panels: Panels) {
  const machineId = panels.node.ID;
  const editor = useDashboardLayout(machineId, panels.tv ? "tv" : "default");
  const { draft } = editor;
  const [drag, setDrag] = useState<PanelId>();
  const size = useSyncExternalStore(subscribe, screen, () => "phone" as const);
  const cards =
    draft?.cards ??
    cardsOf(editor.live, panels.tv ? "tv" : "default", machineId === "local");
  const showPower = cards.some((c) => c.id === "power" && !c.hidden);
  const { data: reading } = useData<PowerResponse>(
    showPower ? "/api/power?node=" + encodeURIComponent(machineId) : "",
    powerInterval,
  );
  const power =
    reading?.assigned && !reading.problem && Number.isFinite(reading.watts)
      ? reading
      : undefined;
  const content = {
    ...panels,
    power: <PowerPanel data={power} />,
  };
  const available = new Set<string>(
    Object.keys(names).filter((id) => content[id as PanelId] != null),
  );
  const grid = arrange(
    cards,
    draft?.scope === "shared" ? new Set(cards.map((c) => c.id)) : available,
    size,
  );
  const [openNetwork, setOpenNetwork] = useState<string>();
  const netExpanded = openNetwork === machineId;
  const netRow = grid.find((c) => c.id === "network")?.row;
  const [openPower, setOpenPower] = useState<string>();
  const powerExpanded = openPower === machineId;
  const powerRow = grid.find((c) => c.id === "power")?.row;
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  if (panels.tv && !editor.live && !editor.error)
    return <p className="text-muted-foreground text-sm">Loading TV layout…</p>;
  return (
    <>
      {panels.tv ? (
        editor.error && (
          <p role="alert" className="mb-3 text-sm text-amber-400">
            {editor.error}
          </p>
        )
      ) : (
        <LayoutEditor
          editor={editor}
          machine={machineId}
          available={available}
        />
      )}
      {!grid.length && (
        <p className="text-sm text-muted-foreground">
          No visible cards for this machine. Edit the{" "}
          {panels.tv ? "TV" : "dashboard"} layout to show more.
        </p>
      )}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={({ active }) => setDrag(active.id as PanelId)}
        onDragCancel={() => setDrag(undefined)}
        onDragEnd={({ active, over }) => {
          setDrag(undefined);
          if (!over || !draft || over.id === active.id) return;
          const from = cards.findIndex((c) => c.id === active.id),
            to = cards.findIndex((c) => c.id === over.id);
          if (from >= 0 && to >= 0) editor.change(arrayMove(cards, from, to));
        }}
      >
        <SortableContext items={grid.map((c) => c.id)}>
          <div
            className={`grid grid-cols-12 items-stretch gap-y-4 sm:gap-x-4 ${
              draft?.profile === "tv" || panels.tv ? "" : "monitor-compact"
            }`}
          >
            {grid.flatMap(({ id, span, row }, index) => {
              const tile = (
                <LayoutTile key={id} id={id} span={span} editor={editor}>
                  {content[id] ?? <UnavailablePanel panel={id} />}
                  {id === "power" && !draft && power && (
                    <DetailsButton
                      label="Power details"
                      target="power-details"
                      expanded={powerExpanded}
                      toggle={() =>
                        setOpenPower(powerExpanded ? undefined : machineId)
                      }
                    />
                  )}
                  {!draft &&
                    id === "network" &&
                    !!panels.interfaces?.length && (
                      <DetailsButton
                        label="Network details"
                        target="network-details"
                        expanded={netExpanded}
                        toggle={() =>
                          setOpenNetwork(netExpanded ? undefined : machineId)
                        }
                      />
                    )}
                  {!draft &&
                    (id === "cpu" || id === "memory" || id === "disk") && (
                      <HardwareDialog
                        key={machineId}
                        node={panels.node}
                        panel={id}
                      />
                    )}
                </LayoutTile>
              );
              const items = [tile];
              if (grid[index + 1]?.row === row) return items;
              if (
                row === netRow &&
                netExpanded &&
                !draft &&
                panels.interfaces?.length
              )
                items.push(
                  <NetworkDetails
                    key={"network-" + machineId}
                    interfaces={panels.interfaces}
                  />,
                );
              if (row === powerRow && powerExpanded && !draft && power)
                items.push(
                  <PowerDetails
                    key={"power-" + machineId}
                    machine={machineId}
                    data={power}
                  />,
                );
              return items;
            })}
          </div>
        </SortableContext>
        <DragOverlay dropAnimation={null}>
          {drag && (
            <div className="rounded-xl border bg-popover p-4 text-sm shadow-md">
              {names[drag]}
            </div>
          )}
        </DragOverlay>
      </DndContext>
    </>
  );
}

function DetailsButton({
  label,
  target,
  expanded,
  toggle,
}: {
  label: string;
  target: string;
  expanded: boolean;
  toggle: () => void;
}) {
  return (
    <button
      type="button"
      data-panel-trigger=""
      aria-label={label}
      aria-expanded={expanded}
      aria-controls={expanded ? target : undefined}
      onClick={toggle}
      className="absolute -inset-4 rounded-xl text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
    >
      <ChevronDown
        aria-hidden
        className={`absolute top-4 right-4 size-4 motion-safe:transition-transform ${expanded ? "rotate-180" : ""}`}
      />
    </button>
  );
}
