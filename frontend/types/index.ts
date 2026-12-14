export interface CPUInfo {
  details?: {
    model?: string
    arch?: string
    sockets?: number
    physical?: number
    caches?: string[]
    mhz?: number
    times?: Record<string, number>
  }
  usage_percent: number
  cores: number
  per_core?: number[]
}

export interface RAMInfo {
  speed?: { rates_mts: number[]; rated: boolean }
  total: number
  used: number
  free: number
  used_percent: number
}

export interface DiskHealth {
  devices: {
    name: string
    kind: "disk" | "part"
    media?: string
    model?: string
    size?: number
    passed?: boolean
    temperature?: number
    hours?: number
    wear?: number
    rates?: { read: number; write: number; read_ops: number; write_ops: number }
  }[]
  errors?: Record<string, string>
}

export interface DiskInfo {
  device?: string
  filesystem?: string
  inodes_total?: number
  inodes_free?: number
  path: string
  total: number
  used: number
  free: number
  used_percent: number
}

export interface NetworkInfo {
  index?: number
  kind?: string
  state?: string
  addresses?: string[]
  mac?: string
  mtu?: number
  speed_mbps?: number
  duplex?: string
  rx_errors?: number
  tx_errors?: number
  rx_drops?: number
  tx_drops?: number
  rx_packets?: number
  tx_packets?: number
  sample_ms?: number
  rate_valid?: boolean
  interface: string
  bytes_sent: number
  bytes_recv: number
  send_rate_bps: number
  recv_rate_bps: number
}

export interface UptimeInfo {
  seconds: number
  days: number
  hours: number
  minutes: number
}

export interface HostInfo {
  hostname: string
  os: string
  platform: string
  platform_version: string
  kernel_version: string
  cpu_model: string
  local_ips: string[]
}

export interface ProcessInfo {
  pid: number
  name: string
  cpu_percent: number
  mem_rss: number
  mem_percent: number
  status: string
}

export interface LoadAvgInfo {
  load1: number
  load5: number
  load15: number
}

export interface SwapInfo {
  total: number
  used: number
  free: number
  used_percent: number
}

export interface CPUTempInfo {
  sensors?: { name: string; celsius: number }[]
  celsius: number
  available: boolean
}

export interface MetricsResponse {
  cpu: CPUInfo
  ram: RAMInfo
  disk_health?: DiskHealth
  disks: DiskInfo[]
  network: NetworkInfo[]
  uptime: UptimeInfo
  processes: ProcessInfo[]
  load: LoadAvgInfo
  swap: SwapInfo
  cpu_temp: CPUTempInfo
  host: HostInfo
  errors: Record<string, string>
}

export interface PortBinding {
  host_ip: string
  host_port: string
  proto: string
  internal: string
}

export interface ContainerInfo {
  id: string
  name: string
  image: string
  status: string
  running: boolean
  created: number
  ports: PortBinding[]
}

export interface SystemdUnit {
  name: string
  load_state: string
  active_state: string
  sub_state: string
  running: boolean
}

export interface HealthResult {
  id: number
  name: string
  url: string
  status_code: number
  healthy: boolean
  latency_ms: number
}

export interface ServicesResponse {
  docker_revision?: number
  containers: ContainerInfo[]
  systemd: SystemdUnit[]
  health: HealthResult[]
  errors: Record<string, string>
}

export interface PasskeyInfo {
  id: string
  name: string
  createdAt: string
}
