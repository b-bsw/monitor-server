---
name: file-structure
description: Full file tree of monitor-server (updated session 2 — WebSocket, cache, processes, host info)
metadata:
  type: project
---

# File Structure

```
monitor-server/
├── docker-compose.yml              # dev compose: backend + frontend
├── backend/
│   ├── docker-compose.yml          # PRODUCTION compose (used on server) ← always edit this one
│   ├── main.go                     # Gin server, routes, calls handlers.StartCache()
│   ├── go.mod / go.sum
│   ├── config.yaml                 # health endpoint definitions
│   ├── Dockerfile                  # multi-stage Alpine
│   ├── config/
│   │   └── config.go
│   ├── middleware/
│   │   └── jwt.go                  # GenerateToken(), Auth() middleware
│   ├── handlers/
│   │   ├── auth.go                 # POST /auth/login, POST /api/auth/refresh
│   │   ├── metrics.go              # GET /api/metrics, GET /api/services — reads cache
│   │   ├── ws.go                   # GET /ws — WebSocket, reads cache, pushes every 3s/30s
│   │   └── cache.go                # StartCache(), background goroutine, gatherMetrics/Services
│   └── collectors/
│       ├── metrics.go              # CPU/RAM/Disk/Network/Uptime/LoadAvg/Swap/CPUTemp
│       ├── processes.go            # GetTopProcesses(n) — top N by CPU%; KillProcess(pid, force) — SIGTERM/SIGKILL, refuses pid<300 and self
│       ├── hostinfo.go             # GetHostInfo() — hostname/OS/kernel/CPU model/IPs
│       ├── docker.go               # Docker containers via Docker SDK
│       ├── systemd.go              # systemctl list-units (collected but not shown in UI)
│       └── health.go               # HTTP health endpoint checker
└── frontend/
    ├── Dockerfile                  # bun dev server
    ├── next.config.ts              # rewrites: /auth/*, /api/*, /ping → BACKEND_URL
    ├── app/
    │   ├── globals.css
    │   ├── layout.tsx
    │   ├── page.tsx                # redirect → /login
    │   ├── login/page.tsx
    │   └── dashboard/page.tsx      # main dashboard (4-row desktop grid)
    ├── components/
    │   ├── ui/
    │   │   ├── Ring.tsx            # SVG donut ring with transition
    │   │   └── Sparkline.tsx       # animated smooth bezier sparkline (slide-left on new point); optional `maxOverride` prop for fixed-scale y-axis (used by PingPanel)
    │   └── dashboard/
    │       ├── CpuPanel.tsx        # CPU% + ring + sparkline + load avg + temp
    │       ├── RamPanel.tsx        # RAM% + sparkline + swap bar
    │       ├── NetPanel.tsx        # upload/download sparklines
    │       ├── DiskPanel.tsx       # per-mountpoint bars
    │       ├── UptimePanel.tsx     # uptime + host info (OS/kernel/IP/CPU model)
    │       ├── PingPanel.tsx       # latency ping tool; sparkline has 0/100/200ms... y-axis tick labels on the right (session 5)
    │       ├── DockerPanel.tsx     # containers, failed highlighted red
    │       ├── HealthPanel.tsx     # custom HTTP health endpoints
    │       ├── ProcessesPanel.tsx  # top processes, sortable by CPU/MEM/name/PID; per-row term/kill buttons (hover-reveal) call killProcess()
    │       └── SystemHealthPanel.tsx # overall health % gauge bar (avg of cpu/ram/disk/docker/health), bottom row
    ├── hooks/
    │   ├── useMetrics.ts           # WebSocket hook (auto-reconnect 3s), services fallback poll
    │   └── useAnimatedValue.ts     # useAnimatedValue + useAnimatedSeries (rAF interpolation)
    ├── lib/
    │   ├── auth.ts                 # login, refreshToken, apiFetch, token helpers
    │   └── format.ts               # formatBytes, formatBps, formatUptime
    └── types/
        └── index.ts                # all types: MetricsResponse, ServicesResponse, etc.
```

## API Routes
| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | /auth/login | — | exchange passcode for JWT |
| POST | /api/auth/refresh | JWT | issue new 12hr token |
| GET | /api/metrics | JWT | reads background cache |
| GET | /api/services | JWT | reads background cache |
| GET | /ws | JWT (`?token=`) | WebSocket: `{type:"metrics"}` every 3s, `{type:"services"}` every 30s |
| GET | /ping | — | latency ping endpoint |
| POST | /api/ping | JWT | TCP ping to arbitrary host |
| POST | /api/process/kill | JWT | kill a process by PID (SIGTERM, or SIGKILL if `force`) |
