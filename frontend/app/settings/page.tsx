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
  checkPasskeyAvailable,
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
  const [passkeyAvailable, setPasskeyAvailable] = useState(false);
  const [passkeys, setPasskeys] = useState<PasskeyInfo[]>([]);
  const [nickname, setNickname] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<{
    id: string;
    message: string;
  } | null>(null);

  function loadPasskeys() {
    listPasskeys()
      .then(setPasskeys)
      .catch(() => {});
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
    checkPasskeyAvailable().then(setPasskeyAvailable);
    loadPasskeys();
  }, [router]);

  const handleAddPasskey = async () => {
    const trimmed = nickname.trim();
    if (!trimmed) {
      setError("Please enter a name for this passkey");
      return;
    }
    setError("");
    setSuccess(false);
    setLoading(true);
    try {
      await registerPasskey(trimmed);
      setSuccess(true);
      setPasskeyAvailable(true);
      setNickname("");
      loadPasskeys();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add passkey");
    } finally {
      setLoading(false);
    }
  };

  function handleDelete(id: string) {
    setDeletingId(id);
    setDeleteError(null);
    deletePasskey(id)
      .then(() => {
        setPasskeys((prev) => prev.filter((p) => p.id !== id));
        checkPasskeyAvailable().then(setPasskeyAvailable);
      })
      .catch((e) =>
        setDeleteError({
          id,
          message: e instanceof Error ? e.message : "Failed to delete",
        }),
      )
      .finally(() => {
        setDeletingId(null);
        setConfirmingId(null);
      });
  }

  return (
    <MonitorShell page="settings" active="Settings">
      <h1 className="monitor-heading mb-4">Settings</h1>
      <MachineSettings />
      <HealthSettings />
      <PowerSettings />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_clamp(300px,25vw,420px)] items-start">
        <NotificationSettings />

        <Card>
          <div className="flex items-center gap-2 mb-1">
            <Fingerprint size={16} />
            <h2 className="text-sm font-medium text-white">Passkey</h2>
          </div>
          <p className="text-xs text-zinc-400 mb-4">
            {passkeyAvailable
              ? "A passkey is registered for this device. You can sign in without a passcode."
              : "Add a passkey to sign in without entering the passcode."}
          </p>

          {error && (
            <div className="rounded-lg bg-red-500/10 border border-red-500/20 px-3 py-2 text-sm text-red-400 mb-3">
              {error}
            </div>
          )}
          {success && (
            <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/20 px-3 py-2 text-sm text-emerald-400 mb-3">
              Passkey added.
            </div>
          )}

          <Input
            type="text"
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            placeholder="e.g. MacBook Touch ID"
            className="w-full mb-3"
          />

          <Button
            onClick={handleAddPasskey}
            disabled={loading || !nickname.trim()}
            className="w-full"
          >
            {loading ? "Waiting for passkey…" : "Add passkey"}
          </Button>

          {passkeys.length > 0 ? (
            <div className="mt-5 pt-4 border-t border-white/6 space-y-1">
              <div className="text-[10px] font-medium text-zinc-400 uppercase tracking-wide px-2 mb-1.5">
                Registered ({passkeys.length})
              </div>
              {passkeys.map((pk) => (
                <div
                  key={pk.id}
                  className="flex items-center gap-2 rounded-lg px-2 py-2 hover:bg-white/3 transition-colors"
                >
                  <div className="flex-1 min-w-0">
                    <div className="text-xs text-zinc-300 truncate">
                      {pk.name}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-zinc-400">
                        {formatDate(pk.createdAt)}
                      </span>
                      {deleteError?.id === pk.id && (
                        <span className="text-[10px] text-red-400 truncate">
                          {deleteError.message}
                        </span>
                      )}
                    </div>
                  </div>
                  {deletingId === pk.id ? (
                    <span className="text-[10px] text-zinc-400 px-2">
                      deleting…
                    </span>
                  ) : confirmingId === pk.id ? (
                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDelete(pk.id)}
                        className="rounded px-2 py-1 text-[10px] font-medium text-red-400 bg-red-400/10 hover:bg-red-400/20 transition-colors cursor-pointer"
                      >
                        Confirm
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setConfirmingId(null)}
                        className="rounded px-2 py-1 text-[10px] text-zinc-400 hover:text-zinc-300 transition-colors cursor-pointer"
                      >
                        Cancel
                      </Button>
                    </div>
                  ) : (
                    <Button
                      variant="ghost"
                      size="sm"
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
            <p className="mt-4 pt-4 border-t border-white/6 text-[11px] text-zinc-400 text-center">
              No passkeys registered yet.
            </p>
          )}
        </Card>
      </div>
    </MonitorShell>
  );
}
