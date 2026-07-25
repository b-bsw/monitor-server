"use client"
import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { getToken, isTokenExpired, clearToken, registerPasskey, checkPasskeyAvailable } from "@/lib/auth"

export default function SettingsPage() {
  const router = useRouter()
  const checked = useRef(false)
  const [passkeyAvailable, setPasskeyAvailable] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [success, setSuccess] = useState(false)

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
  }, [router])

  const handleAddPasskey = async () => {
    setError("")
    setSuccess(false)
    setLoading(true)
    try {
      await registerPasskey()
      setSuccess(true)
      setPasskeyAvailable(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add passkey")
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100 p-6">
      <div className="max-w-sm mx-auto">
        <div className="flex items-center gap-3 mb-8">
          <button
            onClick={() => router.push("/dashboard")}
            className="text-xs text-zinc-600 hover:text-zinc-400 transition-colors cursor-pointer"
          >
            ← back
          </button>
          <h1 className="text-lg font-semibold text-white">Settings</h1>
        </div>

        <div className="rounded-xl bg-zinc-900/60 border border-white/6 p-4">
          <h2 className="text-sm font-medium text-white mb-1">Passkey</h2>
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

          <button
            onClick={handleAddPasskey}
            disabled={loading}
            className="w-full rounded-xl bg-white text-zinc-950 py-3 text-sm font-semibold transition-all hover:bg-zinc-100 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {loading ? "Waiting for passkey…" : passkeyAvailable ? "Add another passkey" : "Add passkey"}
          </button>
        </div>
      </div>
    </main>
  )
}
