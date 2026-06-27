"use client"
import { useEffect, useRef, useState } from "react"
import { apiFetch } from "@/lib/auth"
import type { MetricsResponse, ServicesResponse } from "@/types"

const METRICS_INTERVAL = 5_000
const SERVICES_INTERVAL = 30_000

export function useMetrics() {
  const [metrics, setMetrics] = useState<MetricsResponse | null>(null)
  const [services, setServices] = useState<ServicesResponse | null>(null)
  const [error, setError] = useState<string | null>(null)

  const fetchMetrics = async () => {
    try {
      const data = await apiFetch<MetricsResponse>("/api/metrics")
      setMetrics(data)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to fetch metrics")
    }
  }

  const fetchServices = async () => {
    try {
      const data = await apiFetch<ServicesResponse>("/api/services")
      setServices(data)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to fetch services")
    }
  }

  useEffect(() => {
    fetchMetrics()
    fetchServices()

    const metricTimer = setInterval(fetchMetrics, METRICS_INTERVAL)
    const serviceTimer = setInterval(fetchServices, SERVICES_INTERVAL)

    return () => {
      clearInterval(metricTimer)
      clearInterval(serviceTimer)
    }
  }, [])

  return { metrics, services, error }
}

export function useAutoRefreshToken() {
  const initialized = useRef(false)

  useEffect(() => {
    if (initialized.current) return
    initialized.current = true

    import("@/lib/auth").then(({ getToken, isTokenExpired, refreshToken, clearToken }) => {
      const token = getToken()
      if (!token) {
        window.location.href = "/login"
        return
      }
      if (isTokenExpired(token)) {
        clearToken()
        window.location.href = "/login"
        return
      }
      refreshToken()
    })
  }, [])
}
