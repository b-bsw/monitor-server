---
name: project-overview
description: monitor-server current architecture, stack, authentication, and deployment configuration (updated 2026-08-28)
metadata:
  type: project
---

# monitor-server

Self-hosted server monitoring dashboard.

## Stack
- **Backend**: Go (Gin) — binary inside Alpine Docker container
- **Frontend**: Next.js 16 + Tailwind CSS v4 + TypeScript
- **Package manager (frontend)**: bun
- **Compose**: two files — `backend/docker-compose.yml` (production, used on server) and root `docker-compose.yml` (dev, both services)

## Architecture
- ntfy notification settings persist in `backend/data/notifications.json` (0600, existing data volume). Authenticated Settings UI configures the destination, token, thresholds, duration, cooldown, and recovery behavior. Tokens are omitted from API responses; omission preserves a saved token, an explicit empty string clears it.
- Resource alert evaluation and HTTP publication run in a separate bounded-channel worker, without blocking metrics collection. All readable processes are evaluated; dashboard output remains the CPU top 20. Per-process CPU now uses sample deltas and PID creation time.
- Full host outages use `backend/cmd/watchdog` deployed on another machine through `backend/watchdog.compose.yml`; it requires independent ntfy configuration via `WATCHDOG_URL`, `WATCHDOG_NAME`, `NTFY_BASE_URL`, `NTFY_TOPIC`, `NTFY_TOKEN`. See `backend/docs/notifications.md`.
- Single server monitored
- Backend collects into **background cache** (goroutine) — REST metrics/services reads and WS read immutable cache snapshots. `POST /api/docker/refresh` is an authenticated exception that collects Docker directly using the existing 5-second collector timeout. Metrics cache refreshes every 1s (`metricsRefresh`), services cache every 5s (`servicesRefresh`)
- WebSocket at `GET /ws?token=` pushes metrics every 1s, services every 5s (both driven by `handlers/cache.go` constants)
- Docker Refresh updates shared services state immediately (including counts and overall health), disables repeated clicks with a spinning icon, and preserves the list with a panel-local error on failure. Automatic services updates remain every 5s. Services collection and manual refresh serialize through publication; Docker revisions prevent stale REST/WS deliveries from reverting the displayed list. Automatic Docker failures also retain the last successful list.
- Frontend connects via WebSocket only for ongoing updates; does one REST fetch of `/api/services` on mount as a fill-in before WS connects (no recurring REST poll — removed since WS now pushes services every 5s)
- Deployed via Cloudflare Tunnel (no direct port exposure)

## Auth
- Single passcode stored in `PASSCODE` env var on backend
- JWT HS256, 12hr expiry
- Silent refresh on page load if token still valid
- Force re-login if token expired
- WS auth: JWT via `?token=` query param (can't send custom headers in WS upgrade)
- Optional WebAuthn passkey login and management; credentials are persisted in `backend/data/passkeys.json`
- Passkey production RP: `server.b-bsw.com` / `https://server.b-bsw.com` (deployment env only; local defaults remain localhost)

## Metrics collected
- CPU usage % + core count + load avg (1/5/15m) + temperature (sensor-based, optional)
- RAM used/total/free/% + Swap used/total/free/%
- Disk per-mountpoint used/total/free/%
- Network per-interface bytes sent/recv + per-second rate deltas
- Uptime (days/hours/minutes)
- Top 20 processes (by CPU%, sortable in frontend by CPU/MEM/name/PID)
- Host info: hostname, OS (from bind-mounted `/host/os-release`), kernel, CPU model, local IPs (from `/proc/1/net/fib_trie`)
- Docker containers (all, failed highlighted)
- Custom HTTP health endpoints (hardcoded in `config.yaml`)

## Systemd
- Systemd panel was **removed** from dashboard (session 2). Backend still collects it (in services response) but frontend no longer shows it.

## Key env vars
- `PASSCODE` — login passcode
- `JWT_SECRET` — HS256 signing key (min 32 chars)
- `NEXT_PUBLIC_WS_URL` — WebSocket base URL e.g. `ws://localhost:8080` (frontend)
- `BACKEND_URL` — internal URL for Next.js rewrites e.g. `http://backend:8080`

## Docker compose notes
- `backend/docker-compose.yml` — production compose used on the actual server, has the real volume mounts
- Root `docker-compose.yml` — dev compose, may lag behind backend compose for new mounts
- Always add new backend volumes to **`backend/docker-compose.yml`** (that's what the server runs)
- `/etc/os-release:/host/os-release:ro` — bind-mount for host OS detection
- `pid: "host"` — for process listing + `/proc/1/net/fib_trie` host IP access
