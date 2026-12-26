---
name: file-structure
description: Major file tree and API routes for monitor-server (updated 2026-12-20)
metadata:
  type: project
---

# File Structure

```
monitor-server/
├── docker-compose.yml              # production, follows the latest GHCR release
├── docker-compose.dev.yml          # local builds and hot reload
├── backend/
│   ├── docker-compose.yml          # legacy production entry point
│   ├── main.go                     # Gin server, routes, calls handlers.StartCache()
│   ├── go.mod / go.sum
│   ├── config.yaml                 # initial health checks, optional Proxmox and agent mappings
│   ├── Dockerfile                  # multi-stage Alpine
│   ├── config/
│   │   └── config.go
│   ├── middleware/
│   │   └── jwt.go                  # GenerateToken(), Auth() middleware
│   ├── agent/                      # native Linux probes and report types
│   ├── power/                      # Tuya client, background sampler, energy aggregation and API
│   ├── internal/outbound/          # destination checks shared by health checks and Tuya
│   ├── cmd/                        # agent and docker-proxy
│   ├── install-agent.sh            # systemd, OpenRC or manual installation
│   ├── handlers/
│   │   ├── fleet.go / fleet_alerts.go # inventory, agent ingestion and alert evaluation
│   │   ├── history.go / proxmox.go # SQLite retention and read-only PVE polling
│   │   ├── auth.go                 # POST /auth/login, POST /api/auth/refresh
│   │   ├── metrics.go              # GET /api/metrics, GET /api/services — reads cache; POST /api/docker/refresh
│   │   ├── ws.go                   # GET /ws — pushes metrics every 1s, services every 5s
│   │   ├── cache.go                # StartCache(), background goroutine, gatherMetrics/Services
│   │   └── passkey.go              # WebAuthn ceremonies (InitPasskey, session TTL sweep) + PasskeyList/PasskeyDelete (session 6)
│   ├── store/
│   │   ├── passkey.go              # PasskeyStore — StoredCredential{Credential, Name, CreatedAt} wrapper, migrates old flat schema on load (session 6)
│   │   └── passkey_test.go         # unit tests: add/round-trip, delete not-found/match, update preserves metadata, old-format migration + self-heal rewrite (session 6)
│   ├── docs/
│   │   └── passkey.md              # passkey setup/usage README: env vars, RPID/origin semantics, prod values, management, limitations (session 6)
│   └── collectors/
│       ├── metrics.go              # CPU/RAM/Disk/Network/Uptime/LoadAvg/Swap/CPUTemp
│       ├── processes.go            # GetTopProcesses(n) — sampled CPU deltas; n=0 evaluates all processes for alerts; REST/WS still top 20.
│       ├── hostinfo.go             # GetHostInfo() — hostname/OS/kernel/CPU model/IPs
│       ├── docker.go               # Docker containers via Docker SDK
│       ├── systemd.go              # systemctl list-units (local service details)
│       └── health.go               # HTTP health endpoint checker
└── frontend/
    ├── Dockerfile                  # standalone production server, Dockerfile.dev for local Compose
    ├── next.config.ts              # rewrites /auth/*, /api/*, /passkey/*, /ping and /ws to BACKEND_URL
    ├── public/
    │   └── sw.js                   # production PWA v4, network-first pages and immutable Next assets with offline fallback
    ├── demo/                       # Isolated frontend dashboard demo with in-browser sample data
    ├── app/
    │   ├── globals.css
    │   ├── layout.tsx
    │   ├── page.tsx                # redirect → /dashboard
    │   ├── login/page.tsx
    │   └── dashboard/page.tsx      # live, fleet, machine details and history views
    ├── components/
    │   ├── HealthSettings.tsx      # HTTP check editor for /api/health-endpoints
    │   ├── PowerSettings.tsx       # Tuya setup, test, assignment and disconnect
    │   ├── MonitorShell.tsx        # shared header, machine picker and navigation
    │   ├── machines/               # shared inventory, searchable picker, display names, source linking and dashboard default
    │   ├── Header.tsx              # clock, connection status, settings and logout
    │   ├── RegisterSW.tsx          # registers /sw.js; reloads once on controllerchange when an updated worker takes over (session 8)
    │   ├── ui/                     # shadcn/ui components and custom charts
    │   │   ├── Ring.tsx            # SVG donut ring with transition
    │   │   └── Sparkline.tsx       # animated smooth bezier sparkline (slide-left on new point); optional `maxOverride` prop for fixed-scale y-axis (used by PingPanel)
    │   └── dashboard/
    │       ├── LocalDashboard.tsx  # local metrics and System Health
    │       ├── TVMode.tsx          # fullscreen, rotation, status and session lifecycle
    │       ├── TVSettings.tsx      # ordered playlist and interval dialog
    │       ├── LayoutEditor.tsx    # profile controls and sortable dashboard cards
    │       ├── layoutModel.ts      # default widths, responsive rows and panel registry
    │       ├── useDashboardLayout.ts # versioned layout reads, drafts, save and reset
    │       ├── LiveLayout.tsx      # shared row-aligned card grid for local and remote machines
    │       ├── MachineCards.tsx    # remote metrics with the original panels
    │       ├── CpuCoresPanel.tsx   # CPU overview, logical CPU usage and temperatures
    │       ├── CpuPanel.tsx        # CPU% + ring + sparkline + load avg + temp
    │       ├── RamPanel.tsx        # RAM% + sparkline + swap bar
    │       ├── PowerPanel.tsx      # live watts, 24-hour history, coverage and costs
    │       ├── NetPanel.tsx        # upload/download sparklines
    │       ├── DiskPanel.tsx       # per-mountpoint bars
    │       ├── UptimePanel.tsx     # uptime + host info (OS/kernel/IP/CPU model)
    │       ├── PingPanel.tsx       # latency ping tool; sparkline has 0/100/200ms... y-axis tick labels on the right (session 5)
    │       ├── DockerPanel.tsx     # containers, failed highlighted red; accessible Refresh button, loading state, local errors
    │       ├── HealthPanel.tsx     # custom HTTP health endpoints
    │       ├── ProcessesPanel.tsx  # top processes, sortable by CPU/MEM/name/PID (read-only)
    │       └── SystemHealthPanel.tsx # overall health % gauge bar (avg of cpu/ram/disk/docker/health), bottom row
    ├── hooks/
    │   ├── useData.ts              # fleet REST + scoped WebSocket updates
    │   ├── useMetrics.ts           # WebSocket hook (auto-reconnect), initial services fetch, refreshDocker and revision ordering
    │   └── useAnimatedValue.ts     # useAnimatedValue + useAnimatedSeries (rAF interpolation)
    ├── app/settings/page.tsx       # Passkey management UI: nickname input + add, list w/ name+date, two-tap delete confirm per row (session 6)
    ├── lib/
    │   ├── auth.ts                 # login, refreshToken, apiFetch, token helpers, registerPasskey(name)/listPasskeys()/deletePasskey(id) (session 6)
    │   └── format.ts               # formatBytes, formatBps, formatUptime
    └── types/
        └── index.ts                # all types: MetricsResponse, ServicesResponse, PasskeyInfo{id,name,createdAt}, etc.
```

## API Routes

Notifications: `backend/notifications/` contains SQLite settings migration and storage, ntfy publication, and the sustained/cooldown/recovery engine. `backend/handlers/notifications.go` connects the worker to cached metrics and authenticated endpoints. `frontend/components/NotificationSettings.tsx` is embedded in Settings. Setup is in `backend/docs/notifications.md`.

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET, PUT | /api/settings/preferences | JWT | shared or node-specific expanded cards |
| GET, PUT | /api/settings/machines | JWT | local alias, shared default and optional Proxmox navigation link |
| GET, PUT, DELETE | /api/settings/dashboard/:profile | JWT | default or tv layout, optional node override |
| GET, PUT | /api/settings/tv | JWT | rotation settings |
| GET, PUT, DELETE | /api/settings/power | JWT | API URL, versioned smart plug assignment and write-only access key |
| POST | /api/settings/power/devices, /api/settings/power/test | JWT | list devices or test one reading |
| GET | /api/power, /api/power/history | JWT | current readings, usage and 24-hour graph for the assigned node |
| GET | /api/notifications | JWT | settings and delivery status; token omitted |
| PUT | /api/notifications | JWT | persist full settings; optional token replacement/clear |
| POST | /api/notifications/test | JWT + rate limit | publish a test to saved destination |

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | /auth/login | — | exchange passcode for JWT |
| POST | /api/auth/refresh | JWT | issue new 12hr token |
| GET | /api/metrics | JWT | reads background cache |
| GET | /api/services | JWT | reads background cache; includes `docker_revision` |
| POST | /api/docker/refresh | JWT | directly collect Docker, update only Docker cache fields; returns `{containers, docker_revision}`; 502 on collector failure |
| GET | /ws | JWT (`?token=`) | WebSocket: `{type:"metrics"}` every 1s, `{type:"services"}` every 5s |
| GET | /ping | — | latency ping endpoint |
| POST | /api/ping | JWT | TCP ping to arbitrary host |
| GET | /api/overview/containers, /api/overview/storage | JWT | Read-only snapshot projections in handlers/inventory.go for frontend/components/fleet, polled every 5s by the active tab |
| GET | /api/overview, /api/nodes, /api/clusters, /api/alerts | JWT | fleet inventory and status |
| GET | /api/nodes/:id | JWT | one machine with its available report |
| GET | /api/nodes/:id/:section | JWT | metrics, history, disks, containers, ports or connections |
| POST | /api/agent/report | Agent bearer token | submit a report for the mapped machine |
| GET | /passkey/available | — | whether any passkey is registered |
| POST | /passkey/login/begin | — | start discoverable passkey login ceremony |
| POST | /passkey/login/finish | — | finish login ceremony, issues JWT |
| POST | /api/passkey/register/begin | JWT | start registration ceremony |
| POST | /api/passkey/register/finish | JWT | finish registration; `?name=` (required) + `?sessionId=` |
| GET | /api/passkey/list | JWT | list registered passkeys (id/name/createdAt only) |
| DELETE | /api/passkey/:id | JWT | delete one passkey by base64url credential ID |

- frontend/components/CommandPalette.tsx handles authenticated search and shortcuts.
- backend/agent/disk.go shares block rates and device inventory between agent and local cache. frontend/components/dashboard/DiskDetails.tsx renders the expansion.
