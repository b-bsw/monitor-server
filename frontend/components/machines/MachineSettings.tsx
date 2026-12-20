"use client";

import { useState } from "react";
import { Server } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MachinePicker } from "./MachinePicker";
import { useMachines } from "./MachineProvider";
import { isProxmox, localLabel, type MachinePreferences } from "./model";

export function MachineSettings() {
  const { machines, localHost, settings, ready, failed, reload, save, error } =
    useMachines();
  const [draft, setDraft] = useState<MachinePreferences>();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [saved, setSaved] = useState(false);
  const current = draft ?? settings;
  const proxmox = machines.filter(isProxmox);
  function change(patch: Partial<MachinePreferences>) {
    setDraft({ ...current, ...patch });
    setSaved(false);
    setFailure("");
  }
  async function submit() {
    if (!draft || busy) return;
    setBusy(true);
    try {
      await save(draft);
      setDraft(undefined);
      setSaved(true);
      setFailure("");
    } catch (e) {
      setFailure(
        e instanceof Error ? e.message : "Cannot save machine settings.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card id="machines" className="mb-4 scroll-mt-24 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-medium">
          <Server size={16} />
          Machines
        </h2>
        <div className="flex items-center gap-3">
          {saved && (
            <span role="status" className="text-xs text-emerald-400">
              Saved
            </span>
          )}
          {(failed || failure) && (
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => {
                setDraft(undefined);
                setFailure("");
                reload();
              }}
            >
              Reload
            </Button>
          )}
          {ready && (
            <Button size="sm" disabled={busy || !draft} onClick={submit}>
              {busy ? "Saving…" : "Save"}
            </Button>
          )}
        </div>
      </div>
      {ready && (
        <div className="grid gap-4 text-xs sm:grid-cols-2 lg:flex">
          <div className="min-w-0 flex-1">
            <label htmlFor="local-display-name">Local display name</label>
            <Input
              id="local-display-name"
              className="mt-1"
              maxLength={64}
              placeholder={localLabel(localHost)}
              value={current.local_name}
              disabled={busy}
              onChange={(e) => change({ local_name: e.target.value })}
            />
          </div>
          <div className="min-w-0 flex-1">
            <label htmlFor="default-machine">Default machine</label>
            <MachinePicker
              label="Default machine"
              id="default-machine"
              className="mt-1"
              disabled={busy}
              machines={machines}
              value={current.default_node}
              onChange={(default_node) => change({ default_node })}
            />
          </div>
          {(proxmox.length > 0 || current.local_target) && (
            <div className="min-w-0 flex-1">
              <label htmlFor="linked-machine">Link Local to Proxmox</label>
              <MachinePicker
                label="Link Local to Proxmox"
                id="linked-machine"
                className="mt-1"
                placeholder="No link"
                allowNone
                disabled={busy}
                machines={proxmox}
                value={current.local_target}
                onChange={(local_target) => change({ local_target })}
              />
            </div>
          )}
        </div>
      )}
      {ready && (
        <p className="text-xs text-muted-foreground">
          The dashboard opens on the default machine for everyone.
          {(proxmox.length > 0 || current.local_target) &&
            " Link only if Monitor runs on that host or guest. One picker entry keeps separate Local and Proxmox views and histories."}
        </p>
      )}
      {!ready && !failed && (
        <p className="text-xs text-muted-foreground">Loading machines…</p>
      )}
      {(failure || failed || error) && (
        <p role="alert" className="text-xs text-red-400">
          {failure ||
            (failed
              ? "Machine settings unavailable."
              : "Machine inventory unavailable.")}
        </p>
      )}
    </Card>
  );
}
