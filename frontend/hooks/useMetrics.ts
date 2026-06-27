"use client"
import { useEffect, useRef, useState, useCallback } from "react"
import { apiFetch } from "@/lib/auth"
import type { MetricsResponse, ServicesResponse } from "@/types"

const METRICS_INTERVAL = 5_000
const SERVICES_INTERVAL = 30_000

export function useMetrics() {
  const [metrics, setMetrics] = useState<MetricsResponse | null>(null)
  const [services, setServices] = useState<ServicesResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null)

  const fetchMetrics = useCallback(async () => {
    try {
      const data = await apiFetch<MetricsResponse>("/api/metrics")
      setMetrics(data)
      setLastUpdated(new Date())
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to fetch metrics")
    }
  }, [])

  const fetchServices = useCallback(async () => {
    try {
      const data = await apiFetch<ServicesResponse>("/api/services")
      setServices(data)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to fetch services")
    }
  }, [])

  useEffect(() => {
    fetchMetrics()
    fetchServices()
    const metricTimer = setInterval(fetchMetrics, METRICS_INTERVAL)
    const serviceTimer = setInterval(fetchServices, SERVICES_INTERVAL)
    return () => {
      clearInterval(metricTimer)
      clearInterval(serviceTimer)
    }
  }, [fetchMetrics, fetchServices])

  return { metrics, services, error, lastUpdated, refetchServices: fetchServices }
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
