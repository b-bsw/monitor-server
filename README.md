# monitor-server

Self-hosted server monitoring dashboard — real-time CPU/RAM/disk/network/process
metrics, Docker container + systemd + HTTP health checks, and passkey or
passcode login.

## Stack

- **Backend**: Go + Gin, single binary, Alpine Docker image
- **Frontend**: Next.js 16 + TypeScript + Tailwind CSS v4, `bun`
- **Realtime**: WebSocket (`/ws?token=`) — metrics every ~1s, services every ~5s
- **Auth**: single shared passcode (JWT, 12h expiry) or WebAuthn passkey

Open `/dashboard` for the original live cards. Use the machine picker to switch hosts, or **All machines** for the fleet. The old `/dashboard/local` link redirects to the local cards.
SQLite stores seven days of one-minute summaries and 24 hours of sampled
connection details in `backend/data/` alongside passkeys and ntfy settings.
See the [Proxmox and Linux agent guide](backend/docs/fleet.md).

## Architecture

```
monitor-server/
├── docker-compose.yml       # dev compose (backend + frontend)
├── backend/
│   ├── docker-compose.yml   # PRODUCTION compose — always edit this one
│   ├── main.go              # Gin server, routes
│   ├── handlers/            # HTTP + WebSocket handlers
│   ├── collectors/          # CPU/RAM/disk/net/process/docker/systemd/health
│   ├── store/               # passkey credential persistence
│   └── docs/passkey.md      # passkey (WebAuthn) setup + usage
└── frontend/
    ├── app/                 # login, dashboard, settings pages
    ├── components/dashboard/
    └── lib/, hooks/, types/
```

## Quick start (Docker Compose)

```bash
cp .env.example .env
# edit .env: set PASSCODE and JWT_SECRET at minimum
docker compose up -d --build
```

Frontend on `http://localhost:3000`, backend on `http://localhost:8000`.

`docker-compose.yml` (root) is for local dev. **`backend/docker-compose.yml`
is what production actually runs** — when adding backend volumes/env, edit
that file first and mirror the change in root for dev parity.

## Local development (without Docker)

```bash
# backend
cd backend
cp .env.example .env   # or export PASSCODE / JWT_SECRET directly
go run .

# frontend
cd frontend
bun install
bun run dev
```

## Environment variables

| Var | Where | Meaning | Default |
|-----|-------|---------|---------|
| `PASSCODE` | backend | login passcode | — (required) |
| `JWT_SECRET` | backend | HS256 signing key, min 32 chars | — (required) |
| `FRONTEND_ORIGIN` | backend | allowed CORS origin | `*` |
| `PASSKEY_RPID` / `PASSKEY_ORIGIN` | backend | WebAuthn passkey config | `localhost` / `http://localhost:3000` — see [`backend/docs/passkey.md`](backend/docs/passkey.md) |
| `BACKEND_PORT` / `FRONTEND_PORT` | compose | exposed ports | `8000` / `3000` |
| `NEXT_PUBLIC_API_URL` | frontend | public backend URL (for non-Docker/Vercel deploys) | same-origin rewrite |
| `NEXT_PUBLIC_WS_URL` | frontend | WebSocket base URL | `ws://localhost:8000` |
| `BACKEND_URL` | frontend | internal URL for Next.js rewrites | `http://backend:8000` |
| `PING_ALLOW_PRIVATE` | backend | allow authenticated host probes to private/LAN addresses | `false` |

Custom HTTP health checks are configured in `backend/config.yaml`, not env vars.

## Features

- CPU, RAM, swap, disk, network, load average, uptime, CPU temperature
- Top 20 processes, sortable and read-only
- Docker container list + systemd unit status + custom HTTP health checks
- TCP ping tool with latency sparkline
- Passkey (WebAuthn) login — register, list, and delete passkeys from
  Settings, in addition to the passcode. See
  [`backend/docs/passkey.md`](backend/docs/passkey.md).

## Notes

- One shared dashboard identity can view all machines. Keep access private.
- Proxmox inventory is discovered automatically. Linux agents are optional.
- Back up `backend/data/passkeys.json` when passkey login is enabled. The file
  contains credential public material and metadata (not private keys), but is
  required to retain registered passkeys across restores.

## Notifications

Configure ntfy in **Settings → Notifications** for sustained CPU, RAM, disk, load, and per-process alerts, including recovery messages. Full host outage detection uses a watchdog on a separate machine. See [setup and deployment](backend/docs/notifications.md).
