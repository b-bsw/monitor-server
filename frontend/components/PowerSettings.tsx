"use client";

import { useState, useEffect } from "react";
import { Zap, ChevronDown, LoaderCircle } from "lucide-react";
import { Collapsible } from "radix-ui";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { apiFetch } from "@/lib/auth";
import { MachinePicker } from "./machines/MachinePicker";
import { useMachines } from "./machines/MachineProvider";

const path = "/api/settings/power";
type Plug = { id: string; name: string };
type Settings = {
  url: string;
  enabled: boolean;
  node: string;
  device: string;
  name: string;
  dps: number;
  divisor: number;
  rate: number | null;
};
type View = {
  version: number;
  has_key: boolean;
  settings: Settings;
};
type Action = "Test connection" | "Test reading" | "Save" | "Disconnect";

export function PowerSettings() {
  const [view, setView] = useState<View>();
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    apiFetch<View>(path, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) {
          setView(data);
          setError(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [retry]);
  return (
    <Collapsible.Root
      asChild
      open={open}
      onOpenChange={(value) => {
        setOpen(value);
        setNotice("");
      }}
    >
      <Card id="power-settings" className="mb-4 scroll-mt-24">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex gap-2 items-center text-sm font-medium">
            <Zap size={16} />
            Power Monitoring
          </h2>
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            {error ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setRetry((n) => n + 1)}
              >
                Retry loading power settings
              </Button>
            ) : (
              <>
                <span className="text-xs text-muted-foreground break-all">
                  {view
                    ? view.has_key && !view.settings.node
                      ? "Select a Beszel machine"
                      : view.settings.enabled
                        ? `${view.settings.name || view.settings.device} · ${view.settings.node}`
                        : "Off"
                    : "Loading…"}
                </span>
                <Collapsible.Trigger asChild>
                  <Button
                    disabled={!view}
                    variant="outline"
                    aria-label="Configure Tuya"
                  >
                    Tuya <ChevronDown className={open ? "rotate-180" : ""} />
                  </Button>
                </Collapsible.Trigger>
              </>
            )}
          </div>
        </div>
        <Collapsible.Content>
          {notice && (
            <p role="status" className="mt-2 text-xs text-emerald-400">
              {notice}
            </p>
          )}
          {view && (
            <PowerForm
              key={view.version}
              view={view}
              saved={(result) => {
                setView(result);
                setNotice(
                  result.has_key
                    ? "Power settings saved."
                    : "Plug disconnected and access key removed.",
                );
              }}
            />
          )}
        </Collapsible.Content>
      </Card>
    </Collapsible.Root>
  );
}

function PowerForm({
  view,
  saved,
}: {
  view: View;
  saved: (view: View) => void;
}) {
  const inventory = useMachines();
  const initial = view.settings;
  const [enabled, setEnabled] = useState(initial.enabled);
  const [url, setUrl] = useState(initial.url ?? "");
  const [key, setKey] = useState("");
  const [plugs, setPlugs] = useState<Plug[]>(
    initial.device ? [{ id: initial.device, name: initial.name }] : [],
  );
  const [device, setDevice] = useState(initial.device);
  const [node, setNode] = useState(initial.node);
  const [dps, setDps] = useState(String(initial.dps));
  const [divisor, setDivisor] = useState(String(initial.divisor));
  const [rate, setRate] = useState(String(initial.rate ?? ""));
  const [action, setAction] = useState<Action>();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState(false);
  const selected = plugs.find((p) => p.id === device);
  const busy = !!action;
  const base = url.trim().replace(/\/+$/, "");
  const savedKey = view.has_key && !!base && base === initial.url;
  const canConnect = !!base && (!!key.trim() || savedKey);

  function resetDevices() {
    setPlugs([]);
    setDevice("");
    setMessage("");
    setError("");
    setConfirm(false);
  }

  async function run(next: Action) {
    if (busy) return;
    setAction(next);
    setError("");
    setMessage("");
    setConfirm(false);
    const settings: Settings = {
      url: url.trim(),
      enabled,
      node,
      device,
      name: selected?.name || device,
      dps: Number(dps),
      divisor: Number(divisor),
      rate: rate === "" ? null : Number(rate),
    };
    const body = JSON.stringify({
      version: view.version,
      settings,
      access_key: key.trim() || undefined,
    });
    try {
      if (next === "Test connection") {
        const list = await apiFetch<Plug[]>(path + "/devices", {
          method: "POST",
          body,
        });
        setPlugs(list);
        if (!list.some((p) => p.id === device))
          setDevice(list.length === 1 ? list[0].id : "");
        setMessage(
          list.length
            ? `Connected · ${list.length} ${list.length === 1 ? "device" : "devices"} found`
            : "Connected · No devices found",
        );
      } else if (next === "Test reading") {
        const sample = await apiFetch<{ raw: number; watts: number }>(
          path + "/test",
          { method: "POST", body },
        );
        setMessage(
          `DPS ${dps} · ${sample.raw} ÷ ${divisor} = ${sample.watts.toLocaleString("en-US", { maximumFractionDigits: 4 })} W`,
        );
      } else {
        const result = await apiFetch<View>(
          path,
          next === "Disconnect"
            ? {
                method: "DELETE",
                body: JSON.stringify({ version: view.version }),
              }
            : { method: "PUT", body },
        );
        saved(result);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Power settings unavailable.");
    } finally {
      setAction(undefined);
    }
  }

  return (
    <form
      className="mt-4 border-t pt-4"
      onSubmit={(e) => {
        e.preventDefault();
        void run("Save");
      }}
    >
      <fieldset disabled={busy} className="min-w-0 space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex gap-2 items-center">
            <Switch
              aria-label="Enable power monitoring"
              checked={enabled}
              onCheckedChange={setEnabled}
            />
            Enable monitoring
          </label>
          <span className="text-muted-foreground">1s · Asia/Bangkok</span>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="min-w-0 grow basis-64">
            API URL
            <Input
              type="url"
              className="mt-1"
              required
              maxLength={2048}
              autoComplete="off"
              spellCheck={false}
              placeholder="https://tuya.example.com"
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                resetDevices();
              }}
            />
          </label>
          <label className="min-w-0 grow basis-56">
            Access Key
            <Input
              type="password"
              className="mt-1"
              autoComplete="new-password"
              placeholder={
                savedKey
                  ? "Saved · enter a new key to replace"
                  : "Enter access key"
              }
              value={key}
              onChange={(e) => {
                setKey(e.target.value);
                resetDevices();
              }}
            />
          </label>
          <Button
            variant="outline"
            type="button"
            disabled={!canConnect}
            onClick={() => run("Test connection")}
          >
            Test connection
          </Button>
        </div>
        {view.has_key && !savedKey && (
          <p className="text-muted-foreground">
            Enter the API URL and its access key to connect. Saved keys are only
            used with the original URL.
          </p>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="min-w-0">
            <label htmlFor="tuya-device">Smart plug</label>
            <Select
              value={device}
              onValueChange={(id) => {
                setDevice(id);
                setMessage("");
              }}
              disabled={busy || !plugs.length}
            >
              <SelectTrigger className="mt-1" id="tuya-device">
                <SelectValue placeholder="Test connection to load plugs" />
              </SelectTrigger>
              <SelectContent>
                {plugs.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name === p.id ? p.id : p.name + " · " + p.id}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="min-w-0">
            <label htmlFor="tuya-machine">Assigned machine</label>
            <MachinePicker
              label="Assigned machine"
              id="tuya-machine"
              className="mt-1"
              machines={inventory.machines}
              value={node.startsWith("beszel.") ? node : ""}
              onChange={setNode}
              disabled={busy}
            />
            {enabled &&
              !inventory.loading &&
              !inventory.machines.some((m) => m.ID === node) && (
                <p className="mt-1 text-amber-400">
                  Select a Beszel machine to display power readings.
                </p>
              )}
            {inventory.error && (
              <p className="mt-1 text-amber-400">
                Machine inventory unavailable
              </p>
            )}
          </div>
        </div>
        <div className="grid grid-cols-2 items-end gap-3 md:grid-cols-4">
          <label>
            Power DPS
            <Input
              className="mt-1"
              type="number"
              min={1}
              max={255}
              required
              value={dps}
              onChange={(e) => {
                setDps(e.target.value);
                setMessage("");
              }}
            />
          </label>
          <label>
            Power divisor
            <Input
              className="mt-1"
              type="number"
              min="0.000001"
              step="any"
              required
              value={divisor}
              onChange={(e) => {
                setDivisor(e.target.value);
                setMessage("");
              }}
            />
          </label>
          <label className="col-span-2 md:col-span-1">
            Electricity rate (THB/kWh)
            <Input
              className="mt-1"
              type="number"
              min={0}
              step="any"
              placeholder="Optional"
              value={rate}
              onChange={(e) => setRate(e.target.value)}
            />
          </label>
          <Button
            type="button"
            className="col-span-2 md:col-span-1"
            variant="outline"
            disabled={!selected || !canConnect}
            onClick={() => run("Test reading")}
          >
            Test reading
          </Button>
        </div>
        {message && (
          <p role="status" className="text-emerald-400">
            {message}
          </p>
        )}
        {error && (
          <p role="alert" className="text-red-400">
            {error}
          </p>
        )}
        <div className="border-t pt-3 flex items-center justify-between flex-wrap gap-3">
          <span className="text-muted-foreground">
            {view.settings.enabled
              ? "Power readings appear on the assigned machine."
              : "Enable monitoring and save to start recording."}
          </span>
          <div className="flex items-center flex-wrap gap-2">
            {busy && <LoaderCircle size={16} className="animate-spin" />}
            {view.has_key &&
              (confirm ? (
                <>
                  <span>Remove the saved key and stop monitoring?</span>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setConfirm(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    onClick={() => run("Disconnect")}
                  >
                    Confirm disconnect
                  </Button>
                </>
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setConfirm(true)}
                >
                  Disconnect
                </Button>
              ))}
            {!confirm && (
              <Button type="submit" disabled={!selected || !canConnect}>
                Save
              </Button>
            )}
          </div>
        </div>
      </fieldset>
    </form>
  );
}
