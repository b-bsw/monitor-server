"use client";
import { useState } from "react";
import Link from "next/link";
import { LayoutGrid, Server } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { apiFetch } from "@/lib/auth";
import { useData } from "@/hooks/useData";
import { useMachines } from "./MachineProvider";

type Choice = { id: string; name: string };
type Connection = {
  enabled: boolean;
  url: string;
  primary: string;
  last_success: number;
  error: string;
  systems: Choice[];
};
const path = "/api/settings/beszel";
export function MachineSettings() {
  const { data, error } = useData<Connection>(path, 6000);
  const { overview } = useMachines();
  const transport = overview?.live_source;
  const lastLive = overview?.live_last_success;
  const [draft, setDraft] = useState<{
    enabled: boolean;
    url: string;
    primary: string;
    token: string;
  }>();
  const [tested, setTested] = useState<Choice[]>();
  const [message, setMessage] = useState("");
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  const current = draft ?? {
    enabled: data?.enabled ?? false,
    url: data?.url ?? "",
    primary: data?.primary ?? "",
    token: "",
  };
  const choices =
    (current.url === data?.url && data?.systems.length && !current.token
      ? data.systems
      : tested) ?? [];
  function change(patch: Partial<typeof current>) {
    setDraft({ ...current, ...patch });
    setFailure("");
    setMessage("");
    if ("url" in patch || "token" in patch) setTested(undefined);
  }
  async function submit(test: boolean) {
    setBusy(true);
    setFailure("");
    setMessage("");
    try {
      const view = await apiFetch<Connection>(path + (test ? "/test" : ""), {
        method: test ? "POST" : "PUT",
        body: JSON.stringify(current.enabled ? current : { enabled: false }),
      });
      if (test) {
        setTested(view.systems);
        setMessage("Connected · " + view.systems.length + " machines");
      } else {
        setDraft({
          enabled: view.enabled,
          url: view.url,
          token: "",
          primary: view.primary,
        });
        setTested((old) => old ?? view.systems);
        setMessage("Saved");
      }
    } catch (e) {
      setFailure(e instanceof Error ? e.message : "Connection failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card id="beszel" className="mb-4 scroll-mt-24 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-medium">
          <Server size={16} />
          Beszel <span className="text-xs text-muted-foreground">Optional</span>
        </h2>
        <div className="flex items-center gap-2">
          <Switch
            aria-label="Use Beszel"
            checked={current.enabled}
            disabled={busy || !data}
            onCheckedChange={(enabled) => change({ enabled })}
          />
          {current.enabled && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy || !data || !current.url}
              onClick={() => submit(true)}
            >
              Test connection
            </Button>
          )}
          <Button
            size="sm"
            disabled={busy || !draft || (current.enabled && !current.url)}
            onClick={() => submit(false)}
          >
            Save
          </Button>
        </div>
      </div>
      {current.enabled && (
        <>
          <fieldset
            disabled={!data || busy}
            className="grid gap-4 text-xs md:grid-cols-3"
          >
            <label>
              API base URL
              <Input
                className="mt-1"
                type="url"
                placeholder="https://example.com"
                value={current.url}
                onChange={(e) =>
                  change({ url: e.target.value, primary: "", token: "" })
                }
              />
            </label>
            <label>
              Access token
              <Input
                className="mt-1"
                type="password"
                autoComplete="new-password"
                placeholder={
                  data?.url && current.url === data.url
                    ? "Leave blank to keep saved token"
                    : "Token without Bearer"
                }
                value={current.token}
                onChange={(e) => change({ token: e.target.value })}
              />
            </label>
            <div>
              Primary machine
              <Select
                disabled={!data || busy}
                value={current.primary || "__all__."}
                onValueChange={(id) =>
                  change({ primary: id === "__all__." ? "" : id })
                }
              >
                <SelectTrigger aria-label="Primary machine" className="mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__.">All machines</SelectItem>
                  {current.primary &&
                    !choices.some((n) => n.id === current.primary) && (
                      <SelectItem value={current.primary}>
                        Unavailable · {current.primary}
                      </SelectItem>
                    )}
                  {choices.map((n) => (
                    <SelectItem key={n.id} value={n.id}>
                      {n.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </fieldset>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              The primary machine opens by default and shows Health and Ping
              from the Monitor backend.
            </p>
            {current.primary && overview?.configured && (
              <Button asChild size="sm" variant="outline">
                <Link href="/dashboard?view=all">
                  <LayoutGrid />
                  View all machines
                </Link>
              </Button>
            )}
          </div>
        </>
      )}
      {!current.enabled && (
        <p className="text-xs text-muted-foreground">
          Local mode shows what the backend can see on this machine or in its
          container. Enable Beszel to monitor multiple machines. Turning it off
          keeps the saved connection.
        </p>
      )}
      {current.enabled && data?.enabled && overview?.configured && (
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground tabular-nums">
          <span
            className={
              transport === "stream" || transport === "live"
                ? "text-emerald-400"
                : "text-amber-400"
            }
          >
            {transport === "stream"
              ? "Live · SSE"
              : transport === "live"
                ? "Live · HTTP"
                : transport === "snapshot"
                  ? "Snapshot fallback"
                  : "Waiting for Live"}
            {!!lastLive &&
              " · " + new Date(lastLive * 1000).toLocaleTimeString("en-GB")}
          </span>
          <span>
            Snapshot ·{" "}
            {overview.last_success
              ? new Date(overview.last_success * 1000).toLocaleTimeString(
                  "en-GB",
                )
              : "Waiting"}
          </span>
          {overview.live_error && (
            <span className="text-amber-400">{overview.live_error}</span>
          )}
        </div>
      )}
      <div className="text-xs text-zinc-400" role="status">
        {current.enabled && data?.enabled && data.url
          ? `${data.systems.length} machines`
          : data
            ? current.enabled
              ? message === "Saved"
                ? "Waiting for first snapshot"
                : "Not configured"
              : ""
            : "Loading…"}
        {message && <span className="ml-2 text-emerald-400">{message}</span>}
        {(failure || error || (current.enabled && data?.error)) && (
          <p className="mt-1 text-red-400">
            {failure || error || (current.enabled && data?.error)}
          </p>
        )}
      </div>
    </Card>
  );
}
