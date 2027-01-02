"use client";
import Link from "next/link";
import {
  Tv,
  EyeOff,
  GripVertical,
  LayoutGrid,
  Plus,
  RotateCcw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  names,
  widths,
  type LayoutCard,
  type PanelId,
  type Span,
} from "./layoutModel";
import type { useDashboardLayout } from "./useDashboardLayout";
import { useSortable } from "@dnd-kit/sortable";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

type Editor = ReturnType<typeof useDashboardLayout>;
const sourceLabels = {
  node: "This machine has its own layout.",
  shared: "Using the shared layout.",
  builtin: "Using the built-in layout.",
};

export function LayoutEditor({
  editor: e,
  machine,
  available,
}: {
  editor: Editor;
  machine: string;
  available: Set<string>;
}) {
  const { draft: d, busy } = e;
  const empty = d && !d.cards.some((c) => !c.hidden && available.has(c.id));
  const hidden =
    d?.cards.filter((c) => c.hidden && Object.hasOwn(names, c.id)) ?? [];
  return (
    <div className="mb-3 space-y-2">
      {!d ? (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <span role="status" className="text-xs text-muted-foreground">
            {e.notice}
          </span>
          <Button
            asChild
            size="sm"
            variant="outline"
            className="text-xs pointer-coarse:min-h-11"
          >
            <Link href={"/dashboard?tv=1&node=" + encodeURIComponent(machine)}>
              <Tv />
              TV mode
            </Link>
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="text-xs pointer-coarse:min-h-11"
            disabled={busy || !e.live}
            onClick={() => e.edit()}
          >
            <LayoutGrid />
            Edit layout
          </Button>
        </div>
      ) : (
        <Card className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="mr-2 text-sm font-medium">Edit layout</h2>
            <Select
              disabled={busy || d.dirty}
              value={d.profile}
              onValueChange={(v) =>
                e.edit(v === "tv" ? "tv" : "default", d.scope)
              }
            >
              <SelectTrigger aria-label="Layout profile" className="w-32">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="default">Dashboard</SelectItem>
                <SelectItem value="tv">TV</SelectItem>
              </SelectContent>
            </Select>
            {machine !== "local" && (
              <Select
                disabled={busy || d.dirty}
                value={d.scope}
                onValueChange={(v) =>
                  e.edit(d.profile, v === "shared" ? "shared" : "node")
                }
              >
                <SelectTrigger
                  aria-label="Apply layout to"
                  className="w-52 max-w-full"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="node">This machine · {machine}</SelectItem>
                  <SelectItem value="shared">All machines</SelectItem>
                </SelectContent>
              </Select>
            )}
            <div className="flex flex-wrap gap-1 sm:ml-auto">
              <Button
                size="sm"
                variant="ghost"
                disabled={busy || d.reset}
                onClick={e.reset}
              >
                <RotateCcw />
                Reset
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={e.cancel}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                disabled={busy || !d.dirty || (!d.reset && empty)}
                onClick={e.save}
              >
                {busy ? "Saving…" : "Save"}
              </Button>
            </div>
          </div>
          <p className="text-xs text-muted-foreground" role="status">
            {!d.dirty && <>{sourceLabels[d.original.source]} </>}
            {d.reset
              ? d.scope === "node" && d.shared.source === "shared"
                ? "Save to inherit the shared layout."
                : "Save to restore the built-in layout."
              : empty
                ? "Show at least one available card."
                : "Drag a handle or press Space and use arrow keys. Widths adapt to smaller screens."}{" "}
            {d.dirty && !d.reset && "Save or cancel before switching profiles."}
          </p>
          {hidden.length > 0 && (
            <div className="flex flex-wrap gap-2 items-center">
              <span className="text-xs text-muted-foreground">Hidden</span>
              {hidden.map((c) => (
                <Button
                  key={c.id}
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  aria-label={"Show " + names[c.id as PanelId]}
                  onClick={() =>
                    e.change(
                      d.cards.map((item) =>
                        item === c ? { ...item, hidden: false } : item,
                      ),
                    )
                  }
                >
                  <Plus />
                  {names[c.id as PanelId]}
                </Button>
              ))}
            </div>
          )}
        </Card>
      )}
      {e.error && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-2 text-xs text-red-400"
        >
          {e.error}
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={e.reload}
          >
            {d ? "Discard and reload" : "Retry"}
          </Button>
        </div>
      )}
    </div>
  );
}

export function LayoutTile({
  id,
  span,
  editor: e,
  onChartClick,
  children,
}: {
  id: PanelId;
  span: Span;
  editor: Editor;
  onChartClick?: () => void;
  children: ReactNode;
}) {
  const { draft: d, busy } = e;
  const {
    setNodeRef,
    setActivatorNodeRef,
    attributes,
    listeners,
    isDragging,
    isOver,
  } = useSortable({ id, disabled: !d || busy });
  const label = names[id];
  const change = (patch: Partial<LayoutCard>) =>
    d && e.change(d.cards.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  return (
    <Card
      ref={setNodeRef}
      data-panel={id}
      className={cn(
        "relative flex flex-col compact:shadow-none",
        widths[span],
        isDragging && "opacity-40",
        isOver && !isDragging && "border-ring",
      )}
    >
      {d && (
        <div className="mb-3 flex flex-wrap items-center gap-1 border-b pb-3">
          <Button
            variant="ghost"
            size="sm"
            className="min-w-0 flex-1 touch-none cursor-grab justify-start gap-1 has-[>svg]:px-0 text-xs active:cursor-grabbing"
            ref={setActivatorNodeRef}
            {...attributes}
            {...listeners}
            aria-label={"Move " + label}
            disabled={busy}
          >
            <GripVertical />
            <span className="truncate">{label}</span>
          </Button>
          <Select
            disabled={busy}
            value={String(d.cards.find((c) => c.id === id)?.span)}
            onValueChange={(v) => change({ span: Number(v) as Span })}
          >
            <SelectTrigger
              size="sm"
              aria-label={label + " width"}
              className="w-18 px-2 text-xs"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.keys(widths).map((w) => (
                <SelectItem key={w} value={w}>
                  {Math.round((Number(w) * 100) / 12)}%
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={"Hide " + label}
            disabled={busy}
            onClick={() => change({ hidden: true })}
          >
            <EyeOff />
          </Button>
        </div>
      )}
      <div
        className="@container relative flex-1 min-w-0 grid grid-cols-1"
        inert={!!d}
        onClick={
          onChartClick &&
          ((event) => {
            if (
              event.target instanceof Element &&
              event.target.closest('[data-slot="chart"]')
            )
              onChartClick();
          })
        }
      >
        {children}
      </div>
    </Card>
  );
}
