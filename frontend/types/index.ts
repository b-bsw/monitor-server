export interface HealthResult {
  id: number
  name: string
  url: string
  status_code: number
  healthy: boolean
  latency_ms: number
}

export interface PasskeyInfo {
  id: string
  name: string
  createdAt: string
}
