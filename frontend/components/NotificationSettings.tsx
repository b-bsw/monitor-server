"use client";
import { useMachines } from "./machines/MachineProvider";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";

import { useEffect, useState } from "react";
import {
  Bell,
  Check,
  Cpu,
  ExternalLink,
  HardDrive,
  LoaderCircle,
  MemoryStick,
  Send,
  ShieldCheck,
  Thermometer,
} from "lucide-react";
import { apiFetch, getToken, isTokenExpired } from "@/lib/auth";

type Settings = {
  enabled: boolean;
  base_url: string;
  subscribe: string;
  cpu: number;
  cpu_temperature_c: number;
  ram: number;
  disk: number;
  sustained_seconds: number;
  cooldown_minutes: number;
  recovery: boolean;
};
type Response = {
  version: number;
  settings: Settings;
  has_token: boolean;
  last_success: string | null;
  last_error: string;
};

const rules = [
  {
    key: "cpu",
    label: "CPU usage",
    hint: "Total processor utilization",
    icon: Cpu,
    max: 100,
  },
  {
    key: "ram",
    label: "Memory",
    hint: "Percentage of system RAM",
    icon: MemoryStick,
    max: 100,
  },
  {
    key: "disk",
    label: "Storage",
    hint: "Primary disk of each machine",
    icon: HardDrive,
    max: 100,
  },
  {
    key: "cpu_temperature_c",
    label: "CPU temperature",
    hint: "One alert per physical host",
    icon: Thermometer,
    max: undefined,
  },
] as const;

export function NotificationSettings() {
  const { overview } = useMachines();
  const local = overview?.configured === false;
  const [saved, setSaved] = useState<Response | null>(null);
  const [form, setForm] = useState<Settings | null>(null);
  const [token, setToken] = useState("");
  const [clearToken, setClearToken] = useState(false);
  const [busy, setBusy] = useState<"save" | "test" | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    const auth = getToken();
    if (!auth || isTokenExpired(auth)) return;
    let cancelled = false;
    apiFetch<Response>("/api/notifications")
      .then((result) => {
        if (!cancelled) {
          setSaved(result);
          setForm(result.settings);
          setError("");
        }
      })
      .catch((e) => {
        if (!cancelled)
          setError(
            e instanceof Error ? e.message : "Could not load notifications",
          );
      });
    return () => {
      cancelled = true;
    };
  }, [loadAttempt]);

  const dirty =
    !!form &&
    (JSON.stringify(form) !== JSON.stringify(saved?.settings) ||
      !!token ||
      clearToken);
  const update = <K extends keyof Settings>(key: K, value: Settings[K]) => {
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
    setMessage("");
  };
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form || busy || !dirty) return;
    setBusy("save");
    setError("");
    setMessage("");
    try {
      const result = await apiFetch<Response>("/api/notifications", {
        method: "PUT",
        body: JSON.stringify({
          ...form,
          version: saved?.version,
          ...(clearToken ? { token: "" } : token ? { token } : {}),
        }),
      });
      setSaved(result);
      setForm(result.settings);
      setToken("");
      setClearToken(false);
      setMessage(
        "Settings saved. " +
          (result.settings.enabled
            ? "Resource monitoring is enabled."
            : "Resource alerts are paused."),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save settings");
    } finally {
      setBusy(null);
    }
  }
  async function test() {
    setBusy("test");
    setError("");
    setMessage("");
    try {
      await apiFetch("/api/notifications/test", { method: "POST" });
      setMessage(
        "Test delivered to ntfy. Check the app subscribed to your topic.",
      );
      setSaved((prev) =>
        prev
          ? { ...prev, last_error: "", last_success: new Date().toISOString() }
          : prev,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Test failed");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card
      aria-labelledby="notifications-title"
      className="@container overflow-hidden p-0"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 p-4 border-b border-white/6">
        <div className="flex min-w-0 flex-1 basis-44 gap-2">
          <div className="text-zinc-300 pt-0.5">
            <Bell size={16} />
          </div>
          <div>
            <h2
              id="notifications-title"
              className="scroll-mt-24 text-sm font-medium text-white"
            >
              Notifications
            </h2>
            <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
              Send resource alerts and recovery messages through ntfy.
            </p>
          </div>
        </div>
        {saved && (
          <Badge
            variant="outline"
            className={` ${saved?.settings.enabled ? "border-emerald-400/20 text-emerald-400 bg-emerald-400/5" : "border-white/10 text-muted-foreground"}`}
          >
            {saved?.settings.enabled ? "Enabled" : "Paused"}
          </Badge>
        )}
      </div>
      {error && !form && (
        <div role="alert" className="p-4 text-sm text-red-400">
          {error}
          <Button
            variant="link"
            size="xs"
            type="button"
            onClick={() => {
              setError("");
              setLoadAttempt((v) => v + 1);
            }}
            className="ml-3 underline"
          >
            Retry
          </Button>
        </div>
      )}
      {!form ? (
        !error && (
          <p role="status" className="p-4 text-sm text-muted-foreground">
            Loading notification settings…
          </p>
        )
      ) : (
        <form onSubmit={save}>
          <fieldset disabled={!!busy} className="min-w-0 disabled:opacity-70">
            <div className="p-4 space-y-5">
              <label className="flex items-center justify-between gap-4 cursor-pointer">
                <span>
                  <span className="text-sm text-zinc-200">
                    Enable resource alerts
                  </span>
                  <span className="block text-xs text-muted-foreground mt-1">
                    Runs on the server, even with this page closed.
                  </span>
                </span>
                <Switch
                  checked={form.enabled}
                  onCheckedChange={(value) => update("enabled", value)}
                />
              </label>
              <div className="grid gap-4 @min-[32rem]:grid-cols-2">
                <label className="block text-xs text-muted-foreground">
                  Base URL{" "}
                  <span className="text-muted-foreground">· base_url</span>
                  <Input
                    required
                    type="url"
                    placeholder="https://ntfy.sh"
                    value={form.base_url}
                    onChange={(e) => update("base_url", e.target.value)}
                    className="mt-2"
                  />
                </label>
                <label className="block text-xs text-muted-foreground">
                  Subscribe{" "}
                  <span className="text-muted-foreground">· topic</span>
                  <Input
                    required
                    pattern="[A-Za-z0-9_\-]{1,64}"
                    maxLength={64}
                    placeholder="my-server-alerts"
                    value={form.subscribe}
                    onChange={(e) => update("subscribe", e.target.value)}
                    className="mt-2"
                  />
                  <span className="block text-xs text-muted-foreground mt-2">
                    Use this same topic in your ntfy app.
                  </span>
                </label>
              </div>
              <label className="block text-xs text-muted-foreground">
                Access token{" "}
                <span className="text-muted-foreground">· optional</span>
                <Input
                  type="password"
                  autoComplete="new-password"
                  maxLength={4096}
                  disabled={clearToken}
                  placeholder={
                    saved?.has_token
                      ? "Token saved — leave blank to keep"
                      : "tk_…"
                  }
                  value={token}
                  onChange={(e) => {
                    setToken(e.target.value);
                    setMessage("");
                  }}
                  className="mt-2 font-mono"
                />
              </label>
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <ShieldCheck size={13} />
                  Saved token is never sent back to your browser.
                </span>
                {saved?.has_token && (
                  <label className="flex items-center gap-2 cursor-pointer">
                    <Switch
                      checked={clearToken}
                      onCheckedChange={(value) => {
                        setClearToken(value);
                        setMessage("");
                      }}
                    />
                    Remove saved token
                  </label>
                )}
              </div>
            </div>
            <div className="border-t border-white/6 p-4">
              <div className="flex flex-wrap justify-between items-baseline gap-x-3 gap-y-1 mb-3">
                <h3 className="text-xs font-medium text-zinc-200">
                  Alert thresholds · {local ? "Local" : "Beszel"}
                </h3>
                <span className="text-xs text-muted-foreground">
                  Set 0 to disable a rule
                </span>
              </div>
              <div className="grid gap-x-6 @min-[39rem]:grid-cols-2 @min-[80rem]:grid-cols-4">
                <p className="col-span-full text-xs text-muted-foreground">
                  {!local &&
                    "Machine down and Docker unhealthy alerts are included. "}
                  Missing samples never trigger recovery.
                </p>
                {rules.map(({ key, label, hint, icon: Icon, max }) => (
                  <label
                    key={key}
                    className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 border-t py-3 @max-[17rem]:grid-cols-[auto_minmax(0,1fr)]"
                  >
                    <Icon
                      size={15}
                      className="text-muted-foreground shrink-0"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm text-zinc-200">
                        {label}
                      </span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">
                        {local && key === "disk"
                          ? "Highest filesystem usage"
                          : hint}
                      </span>
                    </span>
                    <span className="flex items-center gap-1 @max-[17rem]:col-span-full @max-[17rem]:justify-end">
                      <Input
                        aria-label={`${label} threshold ${key === "cpu_temperature_c" ? "degrees Celsius" : "percent"}`}
                        required
                        type="number"
                        min={0}
                        max={max}
                        step="any"
                        value={Number.isNaN(form[key]) ? "" : (form[key] ?? 0)}
                        onChange={(e) => update(key, e.target.valueAsNumber)}
                        className="w-26 max-w-full px-2 text-right tabular-nums @max-[10rem]:px-1"
                      />
                      <span className="text-xs text-muted-foreground">
                        {key === "cpu_temperature_c" ? "°C" : "%"}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
              <div className="mt-3 grid items-end gap-4 @min-[20rem]:grid-cols-2">
                <label className="text-xs text-muted-foreground">
                  Sustained for{" "}
                  <span className="text-muted-foreground">· seconds</span>
                  <Input
                    required
                    type="number"
                    min={10}
                    max={3600}
                    value={
                      Number.isNaN(form.sustained_seconds)
                        ? ""
                        : form.sustained_seconds
                    }
                    onChange={(e) =>
                      update("sustained_seconds", e.target.valueAsNumber)
                    }
                    className="mt-2"
                  />
                </label>
                <label className="text-xs text-muted-foreground">
                  Repeat after{" "}
                  <span className="text-muted-foreground">· minutes</span>
                  <Input
                    required
                    type="number"
                    min={1}
                    max={1440}
                    value={
                      Number.isNaN(form.cooldown_minutes)
                        ? ""
                        : form.cooldown_minutes
                    }
                    onChange={(e) =>
                      update("cooldown_minutes", e.target.valueAsNumber)
                    }
                    className="mt-2"
                  />
                </label>
              </div>
              <label className="flex items-center gap-2.5 text-xs text-muted-foreground mt-5 cursor-pointer">
                <Switch
                  checked={form.recovery}
                  onCheckedChange={(value) => update("recovery", value)}
                />
                Notify when resources return to normal
              </label>
              <p className="mt-2 text-xs text-muted-foreground leading-relaxed">
                Brief spikes are ignored. Recovery uses a 5% margin to avoid
                repeated alerts near the limit.
              </p>
            </div>
          </fieldset>
          {error && (
            <p role="alert" className="px-4 pb-4 text-sm text-red-400">
              {error}
            </p>
          )}
          {message && (
            <p
              role="status"
              className="px-4 pb-4 text-xs text-emerald-400 flex items-start gap-2"
            >
              <Check size={14} className="shrink-0" />
              {message}
            </p>
          )}
          <div className="border-t border-white/6 p-4 space-y-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <Button type="submit" disabled={!!busy || !dirty}>
                {busy === "save" && (
                  <LoaderCircle
                    size={14}
                    className="motion-safe:animate-spin"
                  />
                )}
                Save settings
              </Button>
              <Button
                variant="outline"
                type="button"
                onClick={test}
                disabled={!!busy || dirty || !saved?.settings.subscribe}
              >
                {busy === "test" ? (
                  <LoaderCircle
                    size={14}
                    className="motion-safe:animate-spin"
                  />
                ) : (
                  <Send size={13} />
                )}
                Send test
              </Button>
              {saved?.settings.subscribe &&
                /^https?:\/\//.test(saved.settings.base_url) && (
                  <a
                    href={`${saved.settings.base_url}/${encodeURIComponent(saved.settings.subscribe)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-zinc-200 ml-auto"
                  >
                    Subscribe <ExternalLink size={12} />
                  </a>
                )}
            </div>
            <p className="text-xs text-muted-foreground">
              {dirty
                ? "Unsaved changes · save before sending a test."
                : saved?.last_error
                  ? `Last delivery failed: ${saved.last_error}`
                  : saved?.last_success
                    ? `Last delivered ${new Date(saved.last_success).toLocaleString()}`
                    : "No notifications delivered yet. Save your topic, then send a test."}
            </p>
          </div>
        </form>
      )}
    </Card>
  );
}
