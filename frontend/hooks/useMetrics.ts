"use client"
import { useEffect, useRef, useState, useCallback } from "react"
import { apiFetch, clearToken, getToken, isTokenExpired } from "@/lib/auth"
import { FRESH_SECONDS, isMetrics, isServices } from "@/lib/readings"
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
  const [serviceError, setServiceError] = useState<string | null>(null)
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null)
  const [status, setStatus] = useState<"connecting" | "reconnecting" | "live" | "polling">("connecting")

  const [dockerRefreshing, setDockerRefreshing] = useState(false)
  const [dockerError, setDockerError] = useState<string | null>(null)
  const dockerRefreshPending = useRef(false)
  const unmounted = useRef(false)

  // HTTP and WebSocket delivery can arrive out of order across connections.
  const applyServices = useCallback((data: ServicesResponse) => {
    setServiceError(null)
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

  const [reconnectNonce, setReconnectNonce] = useState(0)
  const reconnect = useCallback(() => {
    setStatus("reconnecting")
    setError(null)
    setReconnectNonce((value) => value + 1)
  }, [])

  useEffect(() => {
    unmounted.current = false
    const controller = new AbortController()
    const { signal } = controller
    let socket: WebSocket | undefined
    let retry: ReturnType<typeof setTimeout>
    let silence: ReturnType<typeof setTimeout>
    let attempts = 0
    let streaming = false
    let serviceVersion = 0
    let servicePending = false
    let frame = 0

    function scheduleRetry() {
      if (signal.aborted) return
      streaming = false
      setStatus((current) => current === "live" ? "reconnecting" : current)
      clearTimeout(silence)
      const base = Math.min(WS_MAX_RECONNECT_DELAY, WS_RECONNECT_DELAY * 2 ** attempts++)
      retry = setTimeout(connect, base + Math.random() * Math.min(1_000, base * 0.2))
    }

    function connect() {
      const token = getToken()
      if (!token || signal.aborted) return
      if (isTokenExpired(token)) {
        clearToken()
        window.location.href = "/login"
        return
      }

      try {
        socket = new WebSocket(getWsUrl(token))
      } catch {
        scheduleRetry()
        return
      }
      socket.onclose = scheduleRetry
      socket.onmessage = (ev) => {
        if (signal.aborted) return
        try {
          const msg: unknown = JSON.parse(ev.data)
          if (!isWsMessage(msg)) throw new Error()
          if (msg.type === "metrics") {
            if (!isMetrics(msg.data)) throw new Error()
            frame++
            streaming = true
            attempts = 0
            setStatus("live")
            setError(null)
            setMetrics(msg.data)
            setLastUpdated(new Date())
            // An open socket can stop sending readings without firing onclose.
            clearTimeout(silence)
            silence = setTimeout(() => {
              streaming = false
              setStatus("reconnecting")
            }, (FRESH_SECONDS + 1) * 1000)
          } else if (msg.type === "services") {
            if (!isServices(msg.data)) {
              setServiceError("Invalid service data")
              return
            }
            serviceVersion++
            applyServices(msg.data)
          }
        } catch {
          setError("Invalid live data")
        }
      }
    }

    // Share the lifetime of both transports. Late polls cannot replace a newer frame.
    let pollTimer: ReturnType<typeof setTimeout>
    const request = (path: string) => apiFetch<unknown>(path, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
    })
    async function fetchServices() {
      if (servicePending) return
      servicePending = true
      const version = serviceVersion
      try {
        const services = await request("/api/services")
        if (signal.aborted || serviceVersion !== version) return
        if (!isServices(services)) throw new Error()
        applyServices(services)
      } catch {
        if (!signal.aborted && serviceVersion === version) setServiceError("Services unavailable")
      } finally {
        servicePending = false
      }
    }
    async function poll() {
      if (!streaming) {
        const version = frame
        try {
          const snapshot = await request("/api/metrics")
          if (!signal.aborted && version === frame) {
            if (!isMetrics(snapshot)) throw new Error()
            setStatus("polling")
            setMetrics(snapshot)
            setLastUpdated(new Date())
            setError(null)
          }
        } catch {
          if (!signal.aborted && version === frame) setError("Metrics unavailable")
        }
        if (!signal.aborted && !streaming) void fetchServices()
      }
      if (!signal.aborted) pollTimer = setTimeout(poll, 5000)
    }

    connect()
    void fetchServices()
    pollTimer = setTimeout(poll, 1200)
    return () => {
      unmounted.current = true
      controller.abort()
      clearTimeout(pollTimer)
      clearTimeout(silence)
      clearTimeout(retry)
      if (socket) {
        socket.onclose = socket.onmessage = null
        socket.close()
      }
    }
  }, [reconnectNonce, applyServices])

  return { metrics, services, error: error ?? serviceError, lastUpdated, status, reconnect, refreshDocker, dockerRefreshing, dockerError }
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
  const session = useRef<AbortController | null>(null)
  useEffect(() => () => session.current?.abort(), [])

  const stop = useCallback(() => {
    session.current?.abort()
    session.current = null
    setRunning(false)
  }, [])

  const start = useCallback(async () => {
    if (session.current) return
    const controller = new AbortController()
    session.current = controller
    const { signal } = controller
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
    let sum = 0
    let timer: ReturnType<typeof setTimeout>
    signal.onabort = () => clearTimeout(timer)

    async function ping() {
      sentCount++
      setSent(sentCount)
      const t0 = performance.now()
      try {
        const res = await fetch(
          `${process.env.NEXT_PUBLIC_API_URL ?? ""}/ping?_=${t0}`,
          { cache: "no-store", signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]) }
        )
        if (signal.aborted) return
        if (!res.ok) throw new Error()
        const rtt = performance.now() - t0
        received++
        sum += rtt
        setCurrent(rtt)
        setLatencies(previous => [...previous.slice(-59), rtt])
        setMin(previous => Math.min(previous ?? rtt, rtt))
        setMax(previous => Math.max(previous ?? rtt, rtt))
        setAvg(sum / received)
      } catch {
        if (signal.aborted) return
        setCurrent(null)
      }
      setLoss(((sentCount - received) / sentCount) * 100)
      timer = setTimeout(ping, PING_INTERVAL)
    }
    await ping()
  }, [])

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
