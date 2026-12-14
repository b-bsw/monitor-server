"use client";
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
  Radio,
  Send,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";
import { apiFetch, getToken, isTokenExpired } from "@/lib/auth";

type Settings = {
  enabled: boolean;
  base_url: string;
  subscribe: string;
  cpu: number;
  ram: number;
  disk: number;
  load: number;
  process_cpu: number;
  process_ram: number;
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
    hint: "Checked separately for each mount",
    icon: HardDrive,
    max: 100,
  },
  {
    key: "load",
    label: "System load",
    hint: "1-minute load / core count · 100% = capacity",
    icon: SlidersHorizontal,
    max: 10000,
  },
  {
    key: "process_cpu",
    label: "Process CPU",
    hint: "Every PID · 100% = one CPU core",
    icon: Cpu,
    max: 100000,
  },
  {
    key: "process_ram",
    label: "Process memory",
    hint: "Every PID · percentage of system RAM",
    icon: MemoryStick,
    max: 100,
  },
] as const;

export function NotificationSettings() {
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
    if (!form) return;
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
    <Card aria-labelledby="notifications-title" className="overflow-hidden p-0">
      <div className="flex items-start justify-between gap-4 p-4 border-b border-white/6">
        <div className="flex gap-3">
          <div className="text-zinc-300 pt-0.5">
            <Bell size={19} />
          </div>
          <div>
            <h2
              id="notifications-title"
              className="text-sm font-medium text-white"
            >
              Notifications
            </h2>
            <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
              Send resource alerts and recovery messages through ntfy.
            </p>
          </div>
        </div>
        <Badge
          variant="outline"
          className={` ${saved?.settings.enabled ? "border-emerald-400/20 text-emerald-400 bg-emerald-400/5" : "border-white/10 text-zinc-400"}`}
        >
          {saved?.settings.enabled ? "Enabled" : "Paused"}
        </Badge>
      </div>
      {error && (
        <div
          role="alert"
          className="m-5 rounded-xl border border-red-400/20 bg-red-400/5 px-4 py-3 text-xs text-red-300"
        >
          {error}
          {!form && (
            <Button
              variant="link"
              size="xs"
              type="button"
              onClick={() => setLoadAttempt((v) => v + 1)}
              className="ml-3 underline"
            >
              Retry
            </Button>
          )}
        </div>
      )}
      {!form ? (
        <div className="p-6 text-sm text-zinc-400">
          {error
            ? "Notification settings unavailable."
            : "Loading notification settings…"}
        </div>
      ) : (
        <form onSubmit={save}>
          <fieldset disabled={!!busy} className="disabled:opacity-70">
            <div className="p-4 space-y-5">
              <label className="flex items-center justify-between gap-4 cursor-pointer">
                <span>
                  <span className="text-sm text-zinc-200">
                    Enable resource alerts
                  </span>
                  <span className="block text-xs text-zinc-400 mt-1">
                    Runs on the server, even with this page closed.
                  </span>
                </span>
                <Switch
                  checked={form.enabled}
                  onCheckedChange={(value) => update("enabled", value)}
                />
              </label>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-xs text-zinc-400">
                  Base URL <span className="text-zinc-400">· base_url</span>
                  <Input
                    required
                    type="url"
                    placeholder="https://ntfy.sh"
                    value={form.base_url}
                    onChange={(e) => update("base_url", e.target.value)}
                    className="mt-2"
                  />
                </label>
                <label className="block text-xs text-zinc-400">
                  Subscribe <span className="text-zinc-400">· topic</span>
                  <Input
                    required
                    pattern="[A-Za-z0-9_-]{1,64}"
                    maxLength={64}
                    placeholder="my-server-alerts"
                    value={form.subscribe}
                    onChange={(e) => update("subscribe", e.target.value)}
                    className="mt-2"
                  />
                  <span className="block text-[11px] text-zinc-400 mt-2">
                    Use this same topic in your ntfy app.
                  </span>
                </label>
              </div>
              <label className="block text-xs text-zinc-400">
                Access token <span className="text-zinc-400">· optional</span>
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
              <div className="flex flex-wrap items-center justify-between gap-3 text-[11px] text-zinc-400">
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
              <div className="flex justify-between items-baseline gap-3 mb-4">
                <h3 className="text-xs font-medium text-zinc-200">
                  Alert thresholds
                </h3>
                <span className="text-[11px] text-zinc-400">
                  Set 0 to disable a rule
                </span>
              </div>
              <div className="grid sm:grid-cols-2 2xl:grid-cols-3 gap-3">
                {rules.map(({ key, label, hint, icon: Icon, max }) => (
                  <label
                    key={key}
                    className="flex items-center gap-3 rounded-xl border border-white/6 bg-black/30 p-3"
                  >
                    <Icon size={15} className="text-zinc-400 shrink-0" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs text-zinc-300">
                        {label}
                      </span>
                      <span className="block text-[10px] text-zinc-400 leading-relaxed mt-1">
                        {hint}
                      </span>
                    </span>
                    <span className="flex items-center gap-1">
                      <Input
                        aria-label={`${label} threshold percent`}
                        required
                        type="number"
                        min={0}
                        max={max}
                        step="any"
                        value={form[key]}
                        onChange={(e) => update(key, e.target.valueAsNumber)}
                        className="w-16 px-2 text-right tabular-nums"
                      />
                      <span className="text-[10px] text-zinc-400">%</span>
                    </span>
                  </label>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-4 mt-5">
                <label className="text-xs text-zinc-400">
                  Sustained for <span className="text-zinc-400">· seconds</span>
                  <Input
                    required
                    type="number"
                    min={10}
                    max={3600}
                    value={form.sustained_seconds}
                    onChange={(e) =>
                      update("sustained_seconds", e.target.valueAsNumber)
                    }
                    className="mt-2"
                  />
                </label>
                <label className="text-xs text-zinc-400">
                  Repeat after <span className="text-zinc-400">· minutes</span>
                  <Input
                    required
                    type="number"
                    min={1}
                    max={1440}
                    value={form.cooldown_minutes}
                    onChange={(e) =>
                      update("cooldown_minutes", e.target.valueAsNumber)
                    }
                    className="mt-2"
                  />
                </label>
              </div>
              <label className="flex items-center gap-2.5 text-xs text-zinc-400 mt-5 cursor-pointer">
                <Switch
                  checked={form.recovery}
                  onCheckedChange={(value) => update("recovery", value)}
                />
                Notify when resources return to normal
              </label>
              <p className="mt-2 text-[11px] text-zinc-400 leading-relaxed">
                Brief spikes are ignored. Recovery uses a 5% margin to avoid
                repeated alerts near the limit.
              </p>
            </div>
          </fieldset>
          <div className="mx-4 mb-4 rounded-xl border border-amber-300/10 bg-amber-300/3 p-4 flex gap-3">
            <Radio size={17} className="text-amber-300/70 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-xs text-amber-200/90">
                Server offline detection
              </h3>
              <p className="text-[11px] text-zinc-400 leading-relaxed mt-1">
                A powered-off server cannot send an alert. Run the included
                watchdog on another machine and keep ntfy reachable
                independently. Resource alerts above do not enable outage
                detection.
              </p>
            </div>
          </div>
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
                  <LoaderCircle size={14} className="animate-spin" />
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
                  <LoaderCircle size={14} className="animate-spin" />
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
                    className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-200 ml-auto"
                  >
                    Subscribe <ExternalLink size={12} />
                  </a>
                )}
            </div>
            <p className="text-[11px] text-zinc-400">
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
