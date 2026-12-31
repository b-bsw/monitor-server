# Server Monitor

## Current architecture

- Go/Gin backend and Next.js 16 App Router frontend with Tailwind, shadcn/ui, Lucide and Bun.
- Local starts by default and samples visible resources every second. Native Docker list collection requires an explicit Unix DOCKER_HOST. Compose retains its original isolation. Enabling Beszel stops local sampling. The backend then shares one /v1/stream connection and polls /v1/live every second during stream outages. It also polls /v1/snapshot every six seconds for Docker status, health and fallback data. At most two manual tests per rolling minute share the twelve-request snapshot quota. There is no direct Proxmox connection, Monitor agent or Docker proxy.
- WebSocket overview sends the current view every second. HTTP polling provides fallback. Freshness is evaluated independently for systems and Docker using their sample timestamps and snapshot TTL. Preserve null and zero.
- Machine UptimeSeconds is nullable. Local uses host uptime seconds. Beszel reads optional uptime_seconds when provided. The v1.1.0 schema omits this field. Avoid inferring uptime from observation time or Docker.
- Use local for the standalone machine and beszel.<id> for snapshot machines. Name suffixes are display hints only. In Beszel mode the dashboard opens the primary system, otherwise All machines. Health and browser-to-backend Ping follow that placement.
- Keep fleet.sqlite and passkeys persistent. Beszel settings and tokens stay on the backend. Local and Beszel history use one sample per minute with the original timestamp. Local is stored under standalone.local. Live sparklines keep up to 60 seconds per machine in the browser. Both retain seven days. Shared and machine layouts plus TV settings use Beszel-specific profiles. Legacy history and settings remain in place.
- ntfy observes CPU, RAM and the fullest filesystem for Local. For Beszel it observes CPU, RAM, primary disk, explicit down and unhealthy Docker results. Missing data never establishes recovery.
- See README.md and backend/docs/fleet.md for deployment, rollback and the data contract.

## Auth
- Single passcode stored in `PASSCODE` env var on backend
- JWT HS256, 12hr expiry
- Silent refresh on page load if token still valid
- Force re-login if token expired
- WS auth: JWT via `?token=` query param (can't send custom headers in WS upgrade)
- Optional WebAuthn passkey login and management; credentials are persisted in `backend/data/passkeys.json`
- Passkey production RP: `server.b-bsw.com` / `https://server.b-bsw.com` (deployment env only; local defaults remain localhost)

## Deployment

- Production uses the two released GHCR images and ./backend/data. Development builds the two components and isolates SQLite in dev-data. The demo at port 3001 runs in-browser fixtures.
- CI runs for all branches. CD runs only on newly pushed vX.Y.Z tags, verifies the tagged commit with CI and publishes both images under the pushed version and latest. No standalone agent downloads.
- Set FRONTEND_BIND for trusted LAN access. Preserve FRONTEND_ORIGIN, PASSKEY_RPID and PASSKEY_ORIGIN when retiring an old Compose override.

## Tuya power monitoring

- Settings binds one plug to one machine through a user-supplied TinyTuya API URL. Each URL change requires an explicit access key. Legacy configurations without a URL or valid machine assignment pause polling pending setup. The backend only reads devices and status, keeps the bearer token in fleet.sqlite and exposes only its presence to clients. Disconnect clears the token and preserves usage.
- Enabled monitoring polls once per second independently of the dashboard. The last 60 seconds stay in memory. SQLite stores 24 hours of minute averages and Bangkok day and month totals per machine and device. Failed reads and long gaps reduce coverage. An optional flat THB/kWh rate enables cost estimates.
- Power is visible by default on Dashboard and optional on TV. Layout editing and visibility are independent of setup and connectivity. Show dashes when readings are unavailable and preserve real zero readings. Only the assigned machine shows measurements.
