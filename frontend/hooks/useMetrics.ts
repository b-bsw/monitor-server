"use client"
import { useEffect, useRef, useState, useCallback } from "react"
import { apiFetch, getToken } from "@/lib/auth"
import type { MetricsResponse, ServicesResponse } from "@/types"

const WS_RECONNECT_DELAY = 3_000
const SERVICES_FALLBACK_INTERVAL = 30_000

function getWsUrl(token: string): string {
  // Prefer explicit WS URL (set in docker-compose / .env.local)
  const explicit = process.env.NEXT_PUBLIC_WS_URL
  if (explicit) return `${explicit}/ws?token=${encodeURIComponent(token)}`

  // Fallback: derive from API URL
  const api = process.env.NEXT_PUBLIC_API_URL ?? ""
  const base = api
    .replace(/^https:\/\//, "wss://")
    .replace(/^http:\/\//, "ws://")
  const wsBase = base || `ws://${window.location.host}`
  return `${wsBase}/ws?token=${encodeURIComponent(token)}`
}

export function useMetrics() {
  const [metrics, setMetrics] = useState<MetricsResponse | null>(null)
  const [services, setServices] = useState<ServicesResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null)
  const [connected, setConnected] = useState(false)

  const wsRef = useRef<WebSocket | null>(null)
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const unmounted = useRef(false)

  const fetchServices = useCallback(async () => {
    try {
      const data = await apiFetch<ServicesResponse>("/api/services")
      setServices(data)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to fetch services")
    }
  }, [])

  const connect = useCallback(() => {
    if (unmounted.current) return
    const token = getToken()
    if (!token) return

    const ws = new WebSocket(getWsUrl(token))
    wsRef.current = ws

    ws.onopen = () => {
      if (unmounted.current) { ws.close(); return }
      setConnected(true)
      setError(null)
    }

    ws.onmessage = (ev) => {
      try {
        const msg: { type: string; data: unknown } = JSON.parse(ev.data)
        if (msg.type === "metrics") {
          setMetrics(msg.data as MetricsResponse)
          setLastUpdated(new Date())
        } else if (msg.type === "services") {
          setServices(msg.data as ServicesResponse)
        }
      } catch {
        // ignore parse errors
      }
    }

    ws.onerror = () => {
      setError("WebSocket error")
    }

    ws.onclose = () => {
      setConnected(false)
      if (!unmounted.current) {
        reconnectTimer.current = setTimeout(connect, WS_RECONNECT_DELAY)
      }
    }
  }, [])

  const reconnect = useCallback(() => {
    // cancel any pending auto-reconnect
    if (reconnectTimer.current) {
      clearTimeout(reconnectTimer.current)
      reconnectTimer.current = null
    }
    // close existing connection
    wsRef.current?.close()
    wsRef.current = null
    setError(null)
    // reconnect immediately
    connect()
  }, [connect])

  useEffect(() => {
    unmounted.current = false
    connect()
    // services fallback poll (WS already pushes services every 30s,
    // but this ensures first load if WS is slow)
    fetchServices()
    const serviceTimer = setInterval(fetchServices, SERVICES_FALLBACK_INTERVAL)
    return () => {
      unmounted.current = true
      clearTimeout(reconnectTimer.current ?? undefined)
      clearInterval(serviceTimer)
      wsRef.current?.close()
    }
  }, [connect, fetchServices])

  return { metrics, services, error, lastUpdated, connected, reconnect, refetchServices: fetchServices }
}

const PING_INTERVAL = 1_000

export function usePing() {
  const [latencies, setLatencies] = useState<number[]>([])
  const [current, setCurrent] = useState<number | null>(null)
  const [min, setMin] = useState<number | null>(null)
  const [max, setMax] = useState<number | null>(null)
  const [avg, setAvg] = useState<number | null>(null)
  const [loss, setLoss] = useState(0)
  const [sent, setSent] = useState(0)
  const [running, setRunning] = useState(false)
  const stopRef = useRef(false)

  const stop = useCallback(() => {
    stopRef.current = true
    setRunning(false)
  }, [])

  const start = useCallback(async () => {
    if (running) return
    stopRef.current = false
    setRunning(true)
    setLatencies([])
    setCurrent(null)
    setMin(null)
    setMax(null)
    setAvg(null)
    setLoss(0)
    setSent(0)

    let sentCount = 0
    let received = 0
    const collected: number[] = []

    while (!stopRef.current) {
      if (sentCount > 0) await new Promise((r) => setTimeout(r, PING_INTERVAL))
      if (stopRef.current) break

      sentCount++
      setSent(sentCount)
      const t0 = performance.now()
      try {
        await fetch(
          `${process.env.NEXT_PUBLIC_API_URL ?? ""}/ping?_=${t0}`,
          { method: "GET", cache: "no-store" }
        )
        const rtt = performance.now() - t0
        received++
        collected.push(rtt)
        setCurrent(rtt)
        setLatencies([...collected.slice(-60)])
        const sorted = [...collected].sort((a, b) => a - b)
        setMin(sorted[0])
        setMax(sorted[sorted.length - 1])
        setAvg(collected.reduce((s, v) => s + v, 0) / collected.length)
      } catch {
        setCurrent(null)
      }
      setLoss(sentCount > 0 ? ((sentCount - received) / sentCount) * 100 : 0)
    }

    setRunning(false)
  }, [running])

  return { latencies, current, min, max, avg, loss, sent, running, start, stop }
}

export function useAutoRefreshToken() {
  const initialized = useRef(false)
  useEffect(() => {
    if (initialized.current) return
    initialized.current = true
    import("@/lib/auth").then(({ getToken, isTokenExpired, refreshToken, clearToken }) => {
      const token = getToken()
      if (!token || isTokenExpired(token)) {
        clearToken()
        window.location.href = "/login"
        return
      }
      refreshToken()
    })
  }, [])
}
