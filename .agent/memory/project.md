---
name: project-overview
description: monitor-server current architecture, stack, authentication, and deployment configuration (updated 2026-12-13)
metadata:
  type: project
---

# monitor-server

Self-hosted server monitoring dashboard.

- Live and TV share the 20-second freshness threshold in `frontend/lib/readings.ts`. Local freshness measures receipt of a valid metrics snapshot (WebSocket or HTTP), independent of service messages. Remote readings use agent Seen or inventory Updated. Graphs keep the latest 60 samples, including equal values.

- TV mode at /dashboard?tv=1 uses the TV layout and the authenticated /api/settings/tv playlist. The active screen picks up saves immediately, other screens on reopening. The player renews the signed-in session on entry and every 30 minutes. Playback does not require fullscreen or screen wake lock.

- Live dashboards use @dnd-kit/core and @dnd-kit/sortable with a 12-column layout. Edit either the shared or per-machine layout for the normal or TV profile. Changes and resets are drafts until Save. The normal dashboard never applies the TV profile. CPU expansion remains a per-machine browser preference.
- When Dev and Production show different card orders or visibility, check the layout source in Edit layout. Separate SQLite volumes preserve per-machine and shared layouts across releases. Reset previews the inherited layout and Save confirms it. Undoing an edit back to the original cards keeps Save disabled to avoid creating an override.

## Stack
- **Backend**: Go (Gin) — binary inside Alpine Docker container
- **Frontend**: Next.js 16 + Tailwind CSS v4 + shadcn/ui (New York, zinc) + TypeScript
- **Package manager (frontend)**: bun
- **Compose**: root `docker-compose.yml` for production, `docker-compose.dev.yml` for development and `backend/docker-compose.yml` for legacy installations.

## Architecture
- Run `bun run demo` in `frontend/` for a dashboard preview at http://127.0.0.1:3001. The separate Next.js project in `frontend/demo/` imports the dashboard and resolves auth and data hooks to local simulations. Keep preview code out of the normal app, login and backend rewrites.
- ntfy settings use the shared fleet.sqlite database (0600). A transaction seeds notification_settings once from notifications.json or defaults, preserving any legacy backup. Layout, preferences and TV settings use separate versioned tables. Authenticated Settings UI configures the destination, token, thresholds, duration, cooldown, and recovery behavior. Tokens are omitted from API responses; omission preserves a saved token, an explicit empty string clears it.
- Resource alert evaluation and HTTP publication run in a separate bounded-channel worker, without blocking metrics collection. All readable processes are evaluated; dashboard output remains the CPU top 20. Per-process CPU now uses sample deltas and PID creation time.
- One backend monitors local metrics, independent Linux hosts and optional Proxmox clusters. Users manage guests in Proxmox. Discovery polls the read-only API every five seconds. A failed poll marks the inventory stale.
- Optional Linux agents send HTTPS reports with separate bearer tokens. The backend maps each token to a configured host, node or guest. Agent data augments inventory with in-guest filesystems, processes, ports, network and storage diagnostics where available.
- SQLite WAL in `backend/data/fleet.sqlite` stores seven days of minute summaries and 24 hours of sampled connection details. Process control has been removed.
- Dashboard entry defaults to Local. Settings → Machines can select another default and override the local display name. Explicit node links take priority. The picker groups hosts and guests by Proxmox cluster, separates standalone Linux agents and searches reported IPs, IDs and names. An explicit local_target groups navigation and combines the two inventory entries in All machines → Containers and Storage. Each successful agent section takes precedence over Local, including empty results. Live and history retain separate source IDs. Missing targets fall back to Local. `MonitorShell` shares navigation, page width and scroll behavior across the signed-in UI.
- Backend collects into **background cache** (goroutine) — REST metrics/services reads and WS read immutable cache snapshots. `POST /api/docker/refresh` is an authenticated exception that collects Docker directly using the existing 5-second collector timeout. Metrics cache refreshes every 1s (`metricsRefresh`), services cache every 5s (`servicesRefresh`)
- WebSocket at `GET /ws?token=` pushes metrics every 1s, services every 5s (both driven by `handlers/cache.go` constants)
- Docker Refresh updates shared services state immediately (including counts and overall health), disables repeated clicks with a spinning icon, and preserves the list with a panel-local error on failure. Automatic services updates remain every 5s. Services collection and manual refresh serialize through publication; Docker revisions prevent stale REST/WS deliveries from reverting the displayed list. Automatic Docker failures also retain the last successful list.
- Local metrics fall back to HTTP while disconnected. Fleet views use scoped WebSocket messages for overview and node data plus REST polling for history and inventory.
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
- Expand the CPU card for live logical CPU usage. Local metrics use cpu.per_core and fleet reports use Extra.cores. Expansion is saved per machine in localStorage.
- CPU usage % + core count + load avg (1/5/15m) + temperature (sensor-based, optional)
- Optional ram.speed reports configured MT/s or labeled module ratings from udev or SMBIOS Type 17. Docker can use docker-compose.ram.yml.
- RAM used/total/free/% + Swap used/total/free/%
- Disk per-mountpoint used/total/free/%
- Network per-interface bytes sent/recv + per-second rate deltas
- Uptime (days/hours/minutes)
- Top 20 processes (by CPU%, sortable in frontend by CPU/MEM/name/PID)
- Host info: hostname, OS (from bind-mounted `/host/os-release`), kernel, CPU model, local IPs (from `/proc/1/net/fib_trie`)
- Docker containers (all, failed highlighted)
- Custom HTTP checks managed in Settings → Health API and stored in fleet.sqlite. YAML seeds the list once.

## Systemd
- Service details are available in the machine details view. The agent detects systemd and OpenRC. Other supervisors can run the binary with `--env-file`.

## Key env vars
- Cluster and agent credential variable names are configured via `token_env` in `backend/config.yaml`. Keep secrets in the deployment environment. Agent settings use `MONITOR_URL` and `MONITOR_TOKEN`.
- `PASSCODE` — login passcode
- `JWT_SECRET` — HS256 signing key (min 32 chars)
- `NEXT_PUBLIC_WS_URL` — optional WebSocket override. Compose uses the frontend origin.
- `BACKEND_URL` — internal URL for Next.js API and WebSocket rewrites, normally `http://backend:8000`
- `TUYA_ALLOW_PRIVATE` — opt into trusted LAN and loopback API destinations. Defaults to false.

## CI and releases

GitHub Actions tests both components and checks production and development Compose services on every branch push and pull request. Successful main pushes call the serialized CD workflow. It publishes backend and frontend images for linux/amd64 and linux/arm64 on GHCR and a GitHub Release with both Linux agents and SHA256SUMS. Tags start at v0.1.0 and increment the patch. Vercel remains independent. Production Compose uses monitor-server-frontend and shares monitor-server-backend with the Docker proxy. Root production uses GHCR latest with pull_policy always for all three services. Run `docker compose up -d` after publication to deploy. Only legacy installations use GHCR_OWNER and MONITOR_VERSION in backend/.env.

## Docker compose notes
- All three stacks start frontend, backend and docker-proxy by default. The frontend waits for backend readiness. Production publishes ports on loopback for a reverse proxy or tunnel.
- The backend reads Docker inventory via a restricted Unix socket proxy. The native Linux agent can use a separately configured Docker endpoint.
- Both production entry points share `backend/data/`. The development stack uses its own named volume.
- `/etc/os-release:/host/os-release:ro` — bind-mount for host OS detection
- `pid: "host"` — for process listing + `/proc/1/net/fib_trie` host IP access

- CommandPalette.tsx uses cmdk and Radix Dialog in MonitorShell and TV controls. Authenticated /api/nodes exposes reported local IPs and supported monitoring sections without full reports.
- LiveLayout opens DiskDetails independently of CPU cores. Optional disk_health comes from the local metrics cache or agent Report. Hardware probes are asynchronous. Filesystems stay in the original disks/Disks fields.

- collectors/network.go normalizes local and agent interfaces with sample timestamps, reset-aware rates and optional sysfs metadata. NetworkDetails.tsx keeps a 60-second graph for the selected interface in memory. The agent retains Extra.network for existing history readers.

- collectors/cpu_details.go provides process-cached topology and per-sampler CPU time shares. CPUInfo.details and CPUTempInfo.sensors are optional. CpuCoresPanel exposes Overview, Cores and Temperature tabs. Cores remains the default.

## Tuya power monitoring

- Settings binds one plug to one machine through a user-supplied TinyTuya API URL. Each URL change requires an explicit access key. Legacy configurations without a URL pause polling pending setup. The backend only reads devices and status, keeps the bearer token in fleet.sqlite and exposes only its presence to clients. Disconnect clears the token and preserves usage.
- Enabled monitoring polls once per second independently of the dashboard. The last 60 seconds stay in memory. SQLite stores 24 hours of minute averages and Bangkok day and month totals per machine and device. Failed reads and long gaps reduce coverage. An optional flat THB/kWh rate enables cost estimates.
- Power is visible by default on Dashboard and optional on TV. Layout editing and visibility are independent of setup and connectivity. Show dashes when readings are unavailable and preserve real zero readings. Only the assigned machine shows measurements.
