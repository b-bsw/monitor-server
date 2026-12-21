"use client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { useState, useEffect } from "react";
import { Activity, Plus, Trash2 } from "lucide-react";
import { apiFetch } from "@/lib/auth";
import { Card } from "@/components/ui/card";

type Check = {
  id: number;
  name: string;
  url: string;
  method: string;
  enabled: boolean;
  has_headers: boolean;
};
type Settings = { version: number; items: Check[]; allow_private: boolean };
const path = "/api/health-endpoints";
const empty: Check = {
  id: 0,
  name: "",
  url: "",
  method: "GET",
  enabled: true,
  has_headers: false,
};

export function HealthSettings() {
  const [settings, setSettings] = useState<Settings>();
  const [editing, edit] = useState<Check | null>(null);
  const [deleting, confirmDelete] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    apiFetch<Settings>(path, { signal: controller.signal })
      .then(setSettings)
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, []);

  function reset(item: Check | null = null) {
    edit(item);
    confirmDelete(undefined);
    setError("");
  }

  async function change(method: string, item?: Check, form?: FormData) {
    setBusy(true);
    setError("");
    try {
      const body: Record<string, unknown> = { version: settings?.version };
      if (item && method !== "DELETE") {
        body.name = form?.get("name") ?? item.name;
        body.url = form?.get("url") ?? item.url;
        body.method = form?.get("method") ?? item.method;
        body.enabled = item.enabled;
        const raw = String(form?.get("headers") ?? "").trim();
        if (raw) {
          let headers;
          try {
            headers = JSON.parse(raw);
          } catch {
            throw new Error("Enter valid JSON for headers.");
          }
          if (
            !headers ||
            typeof headers !== "object" ||
            Array.isArray(headers) ||
            Object.values(headers).some((v) => typeof v !== "string")
          )
            throw new Error(
              "Headers must be a JSON object with string values.",
            );
          body.headers = headers;
        }
      }
      setSettings(
        await apiFetch<Settings>(item?.id ? path + "/" + item.id : path, {
          method,
          body: method === "GET" ? undefined : JSON.stringify(body),
        }),
      );
      reset();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update checks.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="health-checks" className="mb-4 scroll-mt-24">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-medium text-white">
            <Activity size={16} />
            Health API
          </h2>
          {!editing && (
            <Button
              variant="outline"
              disabled={!settings || busy || !!deleting}
              onClick={() => reset(empty)}
            >
              <Plus size={15} />
              Add check
            </Button>
          )}
        </div>
        {editing && (
          <form
            className="mt-4"
            onSubmit={(e) => {
              e.preventDefault();
              void change(
                editing.id ? "PUT" : "POST",
                editing,
                new FormData(e.currentTarget),
              );
            }}
          >
            <fieldset
              disabled={busy}
              className="min-w-0 space-y-3 text-xs text-zinc-300"
            >
              <div className="grid gap-3 md:grid-cols-[1fr_110px_2fr]">
                <label>
                  Name
                  <Input
                    className="mt-1 w-full"
                    name="name"
                    required
                    maxLength={120}
                    defaultValue={editing.name}
                    placeholder="Orders API"
                  />
                </label>
                <div>
                  <label htmlFor="health-method">Method</label>
                  <Select
                    name="method"
                    defaultValue={editing.method}
                    disabled={busy}
                  >
                    <SelectTrigger id="health-method" className="mt-1">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Array.from(new Set(["GET", "HEAD", editing.method])).map(
                        (m) => (
                          <SelectItem key={m} value={m}>
                            {m}
                          </SelectItem>
                        ),
                      )}
                    </SelectContent>
                  </Select>
                </div>
                <label>
                  URL
                  <Input
                    className="mt-1 w-full"
                    type="url"
                    required
                    name="url"
                    maxLength={4096}
                    placeholder="https://example.com/health"
                    defaultValue={editing.url}
                  />
                </label>
              </div>
              {!settings?.allow_private && (
                <p className="text-zinc-400">
                  For new LAN or localhost targets, enable
                  HEALTH_ALLOW_PRIVATE=true on the backend.
                </p>
              )}
              <details open={editing.has_headers}>
                <summary className="cursor-pointer">
                  Request headers{" "}
                  {editing.has_headers ? "· saved" : "(optional)"}
                </summary>
                <Textarea
                  aria-label="Request headers"
                  name="headers"
                  spellCheck={false}
                  autoComplete="off"
                  className="mt-2 w-full font-mono"
                  placeholder={'{"Authorization":"Bearer …"}'}
                />
                <p className="text-zinc-400">
                  Leave blank to keep saved headers. Enter {"{}"} to remove
                  them. Replace or remove headers when changing the URL.
                </p>
              </details>
              <div className="flex flex-wrap gap-2">
                <Button>{busy ? "Saving…" : "Save check"}</Button>
                <Button variant="outline" type="button" onClick={() => reset()}>
                  Cancel
                </Button>
              </div>
            </fieldset>
          </form>
        )}
        {error && (
          <div role="alert" className="mt-3 text-xs text-red-400">
            {error}{" "}
            <Button
              variant="link"
              size="xs"
              className="underline"
              disabled={busy}
              onClick={() => change("GET")}
            >
              Reload checks
            </Button>
          </div>
        )}
        {!settings && !error && (
          <p className="mt-3 text-xs text-zinc-400">Loading…</p>
        )}
        {settings && !settings.items.length && !editing && (
          <p className="mt-3 text-xs text-zinc-400">
            Add an HTTP endpoint to monitor its status and response time.
          </p>
        )}
        {settings?.items.map((item) => (
          <div
            key={item.id}
            className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/8 pt-3"
          >
            <div className="min-w-0 flex-1 basis-52">
              <div className="truncate text-sm text-zinc-200">{item.name}</div>
              <div className="truncate text-xs text-zinc-400">
                {item.enabled ? "" : "Paused · "}
                {item.method} {item.url}
              </div>
            </div>
            <fieldset
              disabled={
                busy || !!editing || (!!deleting && deleting !== item.id)
              }
              className="flex min-w-0 flex-wrap items-center gap-1"
            >
              {deleting === item.id ? (
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-xs text-red-400"
                    aria-label={`Confirm delete ${item.name}`}
                    onClick={() => change("DELETE", item)}
                  >
                    Confirm delete
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-xs"
                    onClick={() => reset()}
                  >
                    Cancel
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-xs"
                    aria-label={`Edit ${item.name}`}
                    onClick={() => reset(item)}
                  >
                    Edit
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-xs"
                    aria-label={`${item.enabled ? "Pause" : "Resume"} ${item.name}`}
                    onClick={() =>
                      change("PUT", { ...item, enabled: !item.enabled })
                    }
                  >
                    {item.enabled ? "Pause" : "Resume"}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-xs hover:text-red-400"
                    aria-label={"Delete " + item.name}
                    onClick={() => confirmDelete(item.id)}
                  >
                    <Trash2 size={15} />
                  </Button>
                </>
              )}
            </fieldset>
          </div>
        ))}
      </Card>
    </section>
  );
}
