"use client"
import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { getToken, isTokenExpired, clearToken, refreshToken } from "@/lib/auth"
import { useMetrics } from "@/hooks/useMetrics"
import { MetricsPanels } from "@/components/dashboard/MetricsPanels"
import { ServicesPanels } from "@/components/dashboard/ServicesPanels"

export default function DashboardPage() {
  const router = useRouter()
  const { metrics, services, error } = useMetrics()

  useEffect(() => {
    const token = getToken()
    if (!token || isTokenExpired(token)) {
      clearToken()
      router.replace("/login")
      return
    }
    // silent refresh on page load
    refreshToken()
  }, [router])

  const handleLogout = () => {
    clearToken()
    router.replace("/login")
  }

  return (
    <main className="min-h-screen bg-zinc-950 text-white">
      {/* Header */}
      <header className="sticky top-0 z-10 border-b border-white/5 bg-zinc-950/80 backdrop-blur-sm">
        <div className="max-w-6xl mx-auto px-4 h-14 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-green-400 animate-pulse" />
            <span className="text-sm font-medium text-zinc-300">Server Monitor</span>
          </div>
          <button
            onClick={handleLogout}
            className="text-xs text-zinc-600 hover:text-zinc-400 transition-colors"
          >
            Logout
          </button>
        </div>
      </header>

      {/* Body */}
      <div className="max-w-6xl mx-auto px-4 py-6 space-y-6">
        {error && (
          <div className="rounded-xl bg-red-500/10 border border-red-500/20 px-4 py-3 text-sm text-red-400">
            {error}
          </div>
        )}

        {!metrics && !error && (
          <div className="text-center py-20 text-zinc-600 text-sm">Loading metrics…</div>
        )}

        {metrics && <MetricsPanels metrics={metrics} />}
        {services && <ServicesPanels services={services} />}
      </div>
    </main>
  )
}
