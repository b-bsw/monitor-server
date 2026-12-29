"use client";
import { useState } from "react";
import { Server } from "lucide-react";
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

type Choice = { id: string; name: string };
type Connection = {
  url: string;
  primary: string;
  last_success: number;
  error: string;
  systems: Choice[];
};
const path = "/api/settings/beszel";
export function MachineSettings() {
  const { data, error } = useData<Connection>(path, 6000);
  const [draft, setDraft] = useState<{
    url: string;
    primary: string;
    token: string;
  }>();
  const [tested, setTested] = useState<Choice[]>();
  const [message, setMessage] = useState("");
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  const current = draft ?? {
    url: data?.url ?? "",
    primary: data?.primary ?? "",
    token: "",
  };
  const choices =
    (current.url === data?.url && data?.last_success && !current.token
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
        body: JSON.stringify(current),
      });
      if (test) {
        setTested(view.systems);
        setMessage("Connected · " + view.systems.length + " machines");
      } else {
        setDraft({ url: view.url, token: "", primary: view.primary });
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
          Beszel
        </h2>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={busy || !data || !current.url}
            onClick={() => submit(true)}
          >
            Test connection
          </Button>
          <Button
            size="sm"
            disabled={busy || !draft || !current.url}
            onClick={() => submit(false)}
          >
            Save
          </Button>
        </div>
      </div>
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
      <p className="text-xs text-muted-foreground">
        The primary machine opens by default and shows Health and Ping from the
        Monitor backend.
      </p>
      <div className="text-xs text-zinc-400" role="status">
        {data?.url
          ? data.last_success
            ? `${data.systems.length} machines · Last success ${new Date(data.last_success * 1000).toLocaleString()}`
            : "Waiting for first snapshot"
          : data
            ? "Not configured"
            : "Loading…"}
        {message && <span className="ml-2 text-emerald-400">{message}</span>}
        {(failure || error || data?.error) && (
          <p className="mt-1 text-red-400">{failure || error || data?.error}</p>
        )}
      </div>
    </Card>
  );
}
