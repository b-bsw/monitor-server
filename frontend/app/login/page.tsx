"use client"
import { useState, useEffect, useRef } from "react"
import { login, getToken, isTokenExpired, checkPasskeyAvailable, loginWithPasskey } from "@/lib/auth"

export default function LoginPage() {
  const [passcode, setPasscode] = useState("")
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)
  const [passkeyLoading, setPasskeyLoading] = useState(false)
  const [passkeyAvailable, setPasskeyAvailable] = useState(false)
  const checked = useRef(false)

  useEffect(() => {
    if (checked.current) return
    checked.current = true
    const token = getToken()
    if (token && !isTokenExpired(token)) {
      window.location.replace("/dashboard")
      return
    }
    checkPasskeyAvailable().then(setPasskeyAvailable)
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError("")
    setLoading(true)
    try {
      await login(passcode)
      window.location.replace("/dashboard")
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed")
    } finally {
      setLoading(false)
    }
  }

  const handlePasskeyLogin = async () => {
    setError("")
    setPasskeyLoading(true)
    try {
      await loginWithPasskey()
      window.location.replace("/dashboard")
    } catch (err) {
      setError(err instanceof Error ? err.message : "Passkey login failed")
    } finally {
      setPasskeyLoading(false)
    }
  }

  return (
    <main className="min-h-screen bg-zinc-950 flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-white/5 border border-white/10 mb-4">
            <svg className="w-6 h-6 text-zinc-300" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                d="M5 12h14M12 5l7 7-7 7" />
            </svg>
          </div>
          <h1 className="text-xl font-semibold text-white">Server Monitor</h1>
          <p className="text-sm text-zinc-500 mt-1">Enter your passcode to continue</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <input
            type="password"
            value={passcode}
            onChange={(e) => setPasscode(e.target.value)}
            placeholder="Passcode"
            autoFocus
            className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white placeholder-zinc-600 outline-none focus:border-white/20 transition-colors"
          />

          {error && (
            <div className="rounded-lg bg-red-500/10 border border-red-500/20 px-3 py-2 text-sm text-red-400">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading || !passcode}
            className="w-full rounded-xl bg-white text-zinc-950 py-3 text-sm font-semibold transition-all hover:bg-zinc-100 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {loading ? "Authenticating…" : "Enter"}
          </button>
        </form>

        {passkeyAvailable && (
          <button
            type="button"
            onClick={handlePasskeyLogin}
            disabled={passkeyLoading}
            className="mt-3 w-full rounded-xl border border-white/10 bg-white/5 text-zinc-200 py-3 text-sm font-medium transition-colors hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {passkeyLoading ? "Waiting for passkey…" : "Sign in with passkey"}
          </button>
        )}
      </div>
    </main>
  )
}
