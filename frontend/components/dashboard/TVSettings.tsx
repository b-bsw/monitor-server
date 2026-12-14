"use client";
import { useState } from "react";
import { Dialog } from "radix-ui";
import { ArrowUp, ArrowDown, X, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectValue,
  SelectItem,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useData } from "@/hooks/useData";
import { apiFetch } from "@/lib/auth";

export type TVView = {
  version: number;
  settings: { nodes: string[]; rotate: boolean; interval_seconds: number };
};
export const tvPath = "/api/settings/tv";

type Props = {
  view: TVView;
  machine: string;
  onSave: (view: TVView) => void;
  onClose: () => void;
};

function Form({ view, machine, onSave, onClose }: Props) {
  const { data, error } = useData<
    { ID: string; Name: string; Status: string }[]
  >("/api/nodes", 15000);
  const [nodes, setNodes] = useState(
    view.settings.nodes.length ? view.settings.nodes : [machine],
  );
  const [rotate, setRotate] = useState(view.settings.rotate);
  const [seconds, setSeconds] = useState(view.settings.interval_seconds);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const inventory = new Map(data?.map((n) => [n.ID, n]));
  const choices = Array.from(
    new Set(["local", machine, ...inventory.keys(), ...nodes]),
  );
  function label(id: string) {
    const n = inventory.get(id);
    return [n?.Name && n.Name !== id ? n.Name : null, id, n?.Status]
      .filter(Boolean)
      .join(" · ");
  }
  function move(index: number, delta: number) {
    const next = nodes.slice();
    next.splice(index + delta, 0, ...next.splice(index, 1));
    setNodes(next);
  }
  async function save() {
    setBusy(true);
    setFailure("");
    try {
      const saved = await apiFetch<TVView>(tvPath, {
        method: "PUT",
        body: JSON.stringify({
          version: view.version,
          settings: { nodes, rotate, interval_seconds: seconds },
        }),
      });
      onSave(saved);
    } catch (e) {
      setFailure(
        e instanceof Error ? e.message : "Could not save TV settings.",
      );
      setBusy(false);
    }
  }
  return (
    <>
      <Dialog.Title className="font-semibold">TV settings</Dialog.Title>
      <Dialog.Description className="text-xs text-muted-foreground">
        Save the playback order for all TV displays. Changes apply here and when
        other displays reopen TV mode.
      </Dialog.Description>
      <fieldset disabled={busy} className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={rotate} onCheckedChange={setRotate} />
            Auto rotation
          </label>
          <Select
            value={String(seconds)}
            disabled={!rotate || busy}
            onValueChange={(v) => setSeconds(Number(v))}
          >
            <SelectTrigger aria-label="Rotation interval" className="w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[10, 15, 30, 60, 120].map((s) => (
                <SelectItem key={s} value={String(s)}>
                  {s} seconds
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <h3 className="text-xs text-muted-foreground">Playback order</h3>
          {nodes.map((id, i) => (
            <div
              key={id}
              className="flex items-center gap-1 rounded-lg border p-1"
            >
              <span className="min-w-0 flex-1 break-all px-2 text-xs">
                {i + 1}. {label(id)}
              </span>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={"Move " + id + " up"}
                disabled={!i}
                onClick={() => move(i, -1)}
              >
                <ArrowUp />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={"Move " + id + " down"}
                disabled={i === nodes.length - 1}
                onClick={() => move(i, 1)}
              >
                <ArrowDown />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={"Remove " + id}
                onClick={() => setNodes(nodes.filter((n) => n !== id))}
              >
                <X />
              </Button>
            </div>
          ))}
          <Select
            value=""
            disabled={busy || choices.every((id) => nodes.includes(id))}
            onValueChange={(v) => v && setNodes([...nodes, v])}
          >
            <SelectTrigger aria-label="Add machine">
              <SelectValue placeholder="Add machine" />
            </SelectTrigger>
            <SelectContent>
              {choices
                .filter((id) => !nodes.includes(id))
                .map((id) => (
                  <SelectItem key={id} value={id}>
                    {label(id)}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
          {error && (
            <p role="alert" className="text-xs text-amber-400">
              Machine inventory unavailable.
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            {rotate
              ? "Select at least two machines to rotate."
              : "The first machine stays on screen. Leave the list empty to use the machine you open TV mode from."}
          </p>
        </div>
        {failure && (
          <p role="alert" className="text-sm text-red-400">
            {failure}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={busy || (rotate && nodes.length < 2)}
            onClick={save}
          >
            {busy ? "Saving…" : "Save"}
          </Button>
        </div>
      </fieldset>
    </>
  );
}
export function TVSettings({
  open,
  setOpen,
  ...props
}: Props & { open: boolean; setOpen: (open: boolean) => void }) {
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label="TV settings"
          title="TV settings"
        >
          <Settings2 />
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/75" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 max-h-[90dvh] w-[min(30rem,92vw)] -translate-x-1/2 -translate-y-1/2 space-y-4 overflow-y-auto rounded-xl border-2 bg-card p-5 shadow-xl">
          <Form {...props} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
