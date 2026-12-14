"use client"
import { useEffect, useRef, useState, useCallback } from "react"
import { apiFetch, clearToken, getToken, isTokenExpired } from "@/lib/auth"
import type { ContainerInfo, MetricsResponse, ServicesResponse } from "@/types"

const WS_RECONNECT_DELAY = 3_000
const WS_MAX_RECONNECT_DELAY = 30_000

function isWsMessage(value: unknown): value is { type: string; data: unknown } {
  if (typeof value !== "object" || value === null) return false
  const candidate = value as Record<string, unknown>
  return typeof candidate.type === "string" && "data" in candidate
}

export function getWsUrl(token: string): string {
  // Prefer explicit WS URL (set in docker-compose / .env.local)
  const explicit = process.env.NEXT_PUBLIC_WS_URL
  if (explicit) return `${explicit}/ws?token=${encodeURIComponent(token)}`

  // Fallback: derive from API URL
  const api = process.env.NEXT_PUBLIC_API_URL ?? ""
  const base = api
    .replace(/^https:\/\//, "wss://")
    .replace(/^http:\/\//, "ws://")
  const wsBase = base || `${window.location.protocol === "https:" ? "wss" : "ws"}://${window.location.host}`
  return `${wsBase}/ws?token=${encodeURIComponent(token)}`
}

export function useMetrics() {
  const [metrics, setMetrics] = useState<MetricsResponse | null>(null)
  const [services, setServices] = useState<ServicesResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null)
  const [connected, setConnected] = useState(false)

  const [dockerRefreshing, setDockerRefreshing] = useState(false)
  const [dockerError, setDockerError] = useState<string | null>(null)
  const dockerRefreshPending = useRef(false)
  const unmounted = useRef(false)

  // HTTP and WebSocket delivery can arrive out of order across connections.
  const applyServices = useCallback((data: ServicesResponse) => {
    setServices((previous) => {
      if (previous && (data.docker_revision ?? 0) < (previous.docker_revision ?? 0)) {
        return { ...data, containers: previous.containers, docker_revision: previous.docker_revision,
          errors: { ...data.errors, docker: previous.errors.docker } }
      }
      return data
    })
  }, [])

  const refreshDocker = useCallback(async () => {
    if (dockerRefreshPending.current) return
    dockerRefreshPending.current = true
    setDockerRefreshing(true)
    setDockerError(null)
    try {
      const data = await apiFetch<{ containers: ContainerInfo[]; docker_revision: number }>(
        "/api/docker/refresh", { method: "POST" },
      )
      if (unmounted.current) return
      setServices((previous) => {
        if ((previous?.docker_revision ?? 0) > data.docker_revision) return previous
        const errors = { ...previous?.errors }
        delete errors.docker
        return { systemd: [], health: [], ...previous, ...data, errors }
      })
    } catch (e) {
      if (!unmounted.current) setDockerError(e instanceof Error ? e.message : "Failed to refresh Docker")
    } finally {
      dockerRefreshPending.current = false
      if (!unmounted.current) setDockerRefreshing(false)
    }
  }, [])

  const wsRef = useRef<WebSocket | null>(null)
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const reconnectAttempt = useRef(0)
  const [reconnectNonce, setReconnectNonce] = useState(0)

  const fetchServices = useCallback(async () => {
    try {
      const data = await apiFetch<ServicesResponse>("/api/services")
      applyServices(data)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to fetch services")
    }
  }, [applyServices])

  const reconnect = useCallback(() => {
    // cancel any pending auto-reconnect
    if (reconnectTimer.current) {
      clearTimeout(reconnectTimer.current)
      reconnectTimer.current = null
    }
    // close existing connection
    if (wsRef.current) {
      wsRef.current.onclose = null
      wsRef.current.close()
    }
    wsRef.current = null
    reconnectAttempt.current = 0
    setError(null)
    setReconnectNonce((value) => value + 1)
  }, [])

  useEffect(() => {
    unmounted.current = false
    const connect = () => {
      if (unmounted.current) return
      const token = getToken()
      if (!token) return
      if (isTokenExpired(token)) {
        clearToken()
        window.location.href = "/login"
        return
      }

      const ws = new WebSocket(getWsUrl(token))
      wsRef.current = ws
      ws.onopen = () => {
        if (unmounted.current) { ws.close(); return }
        setConnected(true)
        setError(null)
        reconnectAttempt.current = 0
      }
      ws.onmessage = (ev) => {
        try {
          const parsed: unknown = JSON.parse(ev.data)
          if (!isWsMessage(parsed)) {
            setError("Invalid WebSocket response")
            return
          }
          if (parsed.type === "metrics") {
            setMetrics(parsed.data as MetricsResponse)
            setLastUpdated(new Date())
          } else if (parsed.type === "services") {
            applyServices(parsed.data as ServicesResponse)
          }
        } catch {
          setError("Invalid WebSocket response")
        }
      }
      ws.onerror = () => setError("WebSocket error")
      ws.onclose = () => {
        setConnected(false)
        if (!unmounted.current) {
          const base = Math.min(
            WS_MAX_RECONNECT_DELAY,
            WS_RECONNECT_DELAY * 2 ** reconnectAttempt.current,
          )
          reconnectAttempt.current++
          const delay = base + Math.random() * Math.min(1_000, base * 0.2)
          reconnectTimer.current = setTimeout(connect, delay)
        }
      }
    }

    connect()
    const initialFetch = setTimeout(() => void fetchServices(), 0)
    return () => {
      unmounted.current = true
      clearTimeout(initialFetch)
      clearTimeout(reconnectTimer.current ?? undefined)
      const socket = wsRef.current
      if (socket) {
        socket.onclose = socket.onmessage = socket.onopen = socket.onerror = null
        socket.close()
        wsRef.current = null
      }
    }
  }, [fetchServices, reconnectNonce, applyServices])

  // Keep the live view usable behind proxies without WebSocket upgrades.
  useEffect(() => {
    if (connected || !getToken()) return
    const controller = new AbortController()
    const { signal } = controller
    let timer: ReturnType<typeof setTimeout>
    async function poll() {
      try {
        const snapshot = await apiFetch<MetricsResponse | null>("/api/metrics", { signal })
        if (snapshot && !signal.aborted) {
          setMetrics(snapshot)
          setLastUpdated(new Date())
        }
        const services = await apiFetch<ServicesResponse | null>("/api/services", { signal })
        if (services && !signal.aborted) applyServices(services)
      } catch {
        // The WebSocket reconnect loop and this poll retry independently.
      }
      if (!signal.aborted) timer = setTimeout(poll, 5000)
    }
    timer = setTimeout(poll, 1200)
    return () => { controller.abort(); clearTimeout(timer) }
  }, [connected, applyServices])

  return { metrics, services, error, lastUpdated, connected, reconnect, refetchServices: fetchServices, refreshDocker, dockerRefreshing, dockerError }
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
  useEffect(() => () => { stopRef.current = true }, [])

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
