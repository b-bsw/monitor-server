"use client"
import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import {
  getToken,
  isTokenExpired,
  clearToken,
  registerPasskey,
  checkPasskeyAvailable,
  listPasskeys,
  deletePasskey,
} from "@/lib/auth"
import { Header } from "@/components/Header"
import type { PasskeyInfo } from "@/types"

function TrashIcon() {
  return (
    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 6h18" />
      <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
    </svg>
  )
}

function KeyIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="8" cy="15" r="4" />
      <path d="M10.5 12.5 19 4m0 0h-4m4 0v4M15.5 7.5l2 2" />
    </svg>
  )
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })
  } catch {
    return iso
  }
}

export default function SettingsPage() {
  const router = useRouter()
  const checked = useRef(false)
  const [passkeyAvailable, setPasskeyAvailable] = useState(false)
  const [passkeys, setPasskeys] = useState<PasskeyInfo[]>([])
  const [nickname, setNickname] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [success, setSuccess] = useState(false)
  const [confirmingId, setConfirmingId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [deleteError, setDeleteError] = useState<{ id: string; message: string } | null>(null)

  function loadPasskeys() {
    listPasskeys()
      .then(setPasskeys)
      .catch(() => {})
  }

  useEffect(() => {
    if (checked.current) return
    checked.current = true
    const token = getToken()
    if (!token || isTokenExpired(token)) {
      clearToken()
      router.replace("/login")
      return
    }
    checkPasskeyAvailable().then(setPasskeyAvailable)
    loadPasskeys()
  }, [router])

  const handleAddPasskey = async () => {
    const trimmed = nickname.trim()
    if (!trimmed) {
      setError("Please enter a name for this passkey")
      return
    }
    setError("")
    setSuccess(false)
    setLoading(true)
    try {
      await registerPasskey(trimmed)
      setSuccess(true)
      setPasskeyAvailable(true)
      setNickname("")
      loadPasskeys()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add passkey")
    } finally {
      setLoading(false)
    }
  }

  function handleDelete(id: string) {
    setDeletingId(id)
    setDeleteError(null)
    deletePasskey(id)
      .then(() => {
        setPasskeys((prev) => prev.filter((p) => p.id !== id))
        checkPasskeyAvailable().then(setPasskeyAvailable)
      })
      .catch((e) => setDeleteError({ id, message: e instanceof Error ? e.message : "Failed to delete" }))
      .finally(() => {
        setDeletingId(null)
        setConfirmingId(null)
      })
  }

  return (
    <div className="h-screen relative bg-zinc-950 text-zinc-100 overflow-hidden">
      <Header page="settings" />

      <div className="h-full overflow-y-auto pt-12">
        <main className="max-w-sm mx-auto p-6">
          <h1 className="text-lg font-semibold text-white mb-6">Settings</h1>

          <div className="rounded-xl bg-zinc-900/60 border border-white/6 p-4">
            <div className="flex items-center gap-2 mb-1">
              <KeyIcon />
              <h2 className="text-sm font-medium text-white">Passkey</h2>
            </div>
            <p className="text-xs text-zinc-500 mb-4">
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

            <input
              type="text"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder="e.g. MacBook Touch ID"
              className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white placeholder-zinc-600 outline-none focus:border-white/20 transition-colors mb-3"
            />

            <button
              onClick={handleAddPasskey}
              disabled={loading || !nickname.trim()}
              className="w-full rounded-xl bg-white text-zinc-950 py-3 text-sm font-semibold transition-all hover:bg-zinc-100 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {loading ? "Waiting for passkey…" : "Add passkey"}
            </button>

            {passkeys.length > 0 ? (
              <div className="mt-5 pt-4 border-t border-white/6 space-y-1">
                <div className="text-[10px] font-medium text-zinc-600 uppercase tracking-wide px-2 mb-1.5">
                  Registered ({passkeys.length})
                </div>
                {passkeys.map((pk) => (
                  <div key={pk.id} className="flex items-center gap-2 rounded-lg px-2 py-2 hover:bg-white/3 transition-colors">
                    <div className="flex-1 min-w-0">
                      <div className="text-xs text-zinc-300 truncate">{pk.name}</div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] text-zinc-600">{formatDate(pk.createdAt)}</span>
                        {deleteError?.id === pk.id && (
                          <span className="text-[10px] text-red-400 truncate">{deleteError.message}</span>
                        )}
                      </div>
                    </div>
                    {deletingId === pk.id ? (
                      <span className="text-[10px] text-zinc-500 px-2">deleting…</span>
                    ) : confirmingId === pk.id ? (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => handleDelete(pk.id)}
                          className="rounded px-2 py-1 text-[10px] font-medium text-red-400 bg-red-400/10 hover:bg-red-400/20 transition-colors cursor-pointer"
                        >
                          Confirm
                        </button>
                        <button
                          onClick={() => setConfirmingId(null)}
                          className="rounded px-2 py-1 text-[10px] text-zinc-500 hover:text-zinc-300 transition-colors cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => setConfirmingId(pk.id)}
                        className="p-1.5 rounded text-zinc-600 hover:text-red-400 hover:bg-red-400/10 transition-colors cursor-pointer shrink-0"
                      >
                        <TrashIcon />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-4 pt-4 border-t border-white/6 text-[11px] text-zinc-600 text-center">
                No passkeys registered yet.
              </p>
            )}
          </div>
        </main>
      </div>
    </div>
  )
}
