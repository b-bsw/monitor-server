"use client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  getToken,
  isTokenExpired,
  clearToken,
  registerPasskey,
  authMessage,
  passkeyNameError,
  listPasskeys,
  deletePasskey,
} from "@/lib/auth";
import { MonitorShell } from "@/components/MonitorShell";
import { HealthSettings } from "@/components/HealthSettings";
import { NotificationSettings } from "@/components/NotificationSettings";
import { MachineProvider } from "@/components/machines/MachineProvider";
import { MachineSettings } from "@/components/machines/MachineSettings";
import { PowerSettings } from "@/components/PowerSettings";
import type { PasskeyInfo } from "@/types";
import { Fingerprint, Trash2 } from "lucide-react";

const formatDate = (iso: string): string => {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  } catch {
    return iso;
  }
};

export default function SettingsPage() {
  return (
    <MachineProvider>
      <SettingsContent />
    </MachineProvider>
  );
}

function SettingsContent() {
  const router = useRouter();
  const checked = useRef(false);
  const [listState, setListState] = useState<"loading" | "ready" | "failed">(
    "loading",
  );
  const [passkeys, setPasskeys] = useState<PasskeyInfo[]>([]);
  const [nickname, setNickname] = useState("");
  const saving = useRef(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const nameError = submitted || nickname ? passkeyNameError(nickname) : "";
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<{
    id: string;
    message: string;
  } | null>(null);

  const busy = loading || !!deletingId || listState === "loading";

  // Earlier sections grow independently as their requests finish. Keep the
  // initial deep link visible until the operator starts navigating.
  useEffect(() => {
    const hash = window.location.hash;
    const target = document.getElementById(hash.slice(1));
    const content = target?.closest(".monitor-content");
    if (!target || !content) return;
    const controller = new AbortController();
    const observer = new ResizeObserver(() => {
      if (location.hash !== hash) return stop();
      target.scrollIntoView({ block: "start" });
    });
    function stop() {
      observer.disconnect();
      controller.abort();
    }
    observer.observe(content);
    for (const event of [
      "wheel",
      "pointerdown",
      "touchstart",
      "keydown",
      "hashchange",
    ]) {
      window.addEventListener(event, stop, {
        signal: controller.signal,
        passive: true,
      });
    }
    return stop;
  }, []);

  function loadPasskeys() {
    return listPasskeys()
      .then((items) => {
        setPasskeys(items);
        setListState("ready");
      })
      .catch(() => setListState("failed"));
  }

  useEffect(() => {
    if (checked.current) return;
    checked.current = true;
    const token = getToken();
    if (!token || isTokenExpired(token)) {
      clearToken();
      router.replace("/login");
      return;
    }
    void loadPasskeys();
  }, [router]);

  const handleAddPasskey = async () => {
    if (busy || saving.current) return;
    setSubmitted(true);
    setError("");
    setSuccess("");
    if (passkeyNameError(nickname)) return;
    setConfirmingId(null);
    setDeleteError(null);
    saving.current = true;
    setLoading(true);
    try {
      await registerPasskey(nickname);
      setSuccess("Passkey added.");
      setSubmitted(false);
      setNickname("");
      setListState("loading");
      await loadPasskeys();
    } catch (err) {
      setError(authMessage(err, "Could not add passkey. Try again."));
    } finally {
      saving.current = false;
      setLoading(false);
    }
  };

  function handleDelete(id: string) {
    if (busy || saving.current) return;
    setSuccess("");
    setError("");
    saving.current = true;
    setDeletingId(id);
    setDeleteError(null);
    deletePasskey(id)
      .then(() => {
        setPasskeys((prev) => prev.filter((p) => p.id !== id));
        setSuccess("Passkey deleted.");
      })
      .catch((e) =>
        setDeleteError({
          id,
          message: authMessage(e, "Could not delete passkey. Try again."),
        }),
      )
      .finally(() => {
        saving.current = false;
        setDeletingId(null);
        setConfirmingId(null);
      });
  }

  return (
    <MonitorShell page="settings" active="Settings">
      <h1 className="monitor-heading mb-3">Settings</h1>
      <nav aria-label="Settings sections" className="monitor-tabs mb-4 w-fit max-sm:[&>a]:flex-1 max-sm:[&>a]:basis-1/4 max-sm:[&>a]:px-1">
        {[
          ["beszel", "Beszel"],
          ["health-checks", "Health API"],
          ["power-settings", "Power"],
          ["notifications-title", "Notifications"],
          ["passkeys", "Passkey"],
        ].map(([id, name]) => (
          <Button
            key={id}
            asChild
            size="sm"
            variant="ghost"
            className="text-xs pointer-coarse:min-h-11"
          >
            <a href={"#" + id}>{name}</a>
          </Button>
        ))}
      </nav>
      <MachineSettings />
      <HealthSettings />
      <PowerSettings />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_clamp(300px,25vw,420px)] items-start">
        <NotificationSettings />

        <Card id="passkeys" className="scroll-mt-24">
          <div className="flex items-center gap-2 mb-1">
            <Fingerprint size={16} />
            <h2 className="text-sm font-medium text-white">Passkey</h2>
          </div>
          <p className="text-xs text-zinc-400 mb-4">
            Use a registered passkey to sign in without entering your passcode.
          </p>

          <form
            onSubmit={(event) => {
              event.preventDefault();
              void handleAddPasskey();
            }}
          >
            <label htmlFor="passkey-name" className="mb-1.5 block text-sm">
              Passkey name
            </label>
            <Input
              id="passkey-name"
              required
              dir="auto"
              value={nickname}
              readOnly={loading}
              aria-invalid={!!nameError}
              aria-describedby={nameError ? "passkey-name-error" : undefined}
              onChange={(e) => {
                setNickname(e.target.value);
                setSuccess("");
                setError("");
              }}
              placeholder="e.g. MacBook Touch ID"
            />
            {nameError && (
              <p
                id="passkey-name-error"
                role="alert"
                className="mt-2 text-sm text-red-400"
              >
                {nameError}
              </p>
            )}
            <Button type="submit" disabled={busy} className="mt-3 w-full">
              {loading ? "Waiting for passkey…" : "Add passkey"}
            </Button>
          </form>
          {error && (
            <p role="alert" className="mt-3 text-sm text-red-400 wrap-anywhere">
              {error}
            </p>
          )}
          <p role="status" className="mt-3 text-sm text-emerald-400 empty:mt-0">
            {success}
          </p>

          {listState === "loading" ? (
            <p role="status" className="mt-4 text-sm text-muted-foreground">
              Loading passkeys…
            </p>
          ) : listState === "failed" ? (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <p role="alert" className="text-sm text-red-400">
                Could not load passkeys.
              </p>
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => {
                  setListState("loading");
                  void loadPasskeys();
                }}
              >
                Retry
              </Button>
            </div>
          ) : passkeys.length > 0 ? (
            <div className="mt-5 pt-4 border-t border-white/6 space-y-1">
              <div className="text-xs font-medium text-zinc-400 uppercase tracking-wide px-2 mb-1.5">
                Registered ({passkeys.length})
              </div>
              {passkeys.map((pk) => (
                <div
                  key={pk.id}
                  className="flex flex-wrap items-center gap-2 rounded-lg px-2 py-2 hover:bg-white/3 transition-colors"
                >
                  <div className="flex-1 min-w-28">
                    <div
                      dir="auto"
                      className="text-sm text-zinc-300 wrap-anywhere"
                    >
                      {pk.name}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-zinc-400">
                        {formatDate(pk.createdAt)}
                      </span>
                      {deleteError?.id === pk.id && (
                        <span
                          role="alert"
                          className="text-xs text-red-400 wrap-anywhere"
                        >
                          {deleteError.message}
                        </span>
                      )}
                    </div>
                  </div>
                  {deletingId === pk.id ? (
                    <span className="text-xs text-zinc-400 px-2">
                      deleting…
                    </span>
                  ) : confirmingId === pk.id ? (
                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Confirm deletion of ${pk.name}`}
                        onClick={() => handleDelete(pk.id)}
                        className="rounded px-2 py-1 text-xs font-medium text-red-400 bg-red-400/10 hover:bg-red-400/20 transition-colors cursor-pointer"
                      >
                        Confirm
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setConfirmingId(null)}
                        className="rounded px-2 py-1 text-xs text-zinc-400 hover:text-zinc-300 transition-colors cursor-pointer"
                      >
                        Cancel
                      </Button>
                    </div>
                  ) : (
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Delete passkey ${pk.name}`}
                      disabled={busy}
                      onClick={() => setConfirmingId(pk.id)}
                      className="p-1.5 rounded text-zinc-400 hover:text-red-400 hover:bg-red-400/10 transition-colors cursor-pointer shrink-0"
                    >
                      <Trash2 size={16} />
                    </Button>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-4 pt-4 border-t border-white/6 text-xs text-zinc-400 text-center">
              No passkeys registered yet.
            </p>
          )}
        </Card>
      </div>
    </MonitorShell>
  );
}
