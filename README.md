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
├── docker-compose.yml       # default production stack from GHCR
├── docker-compose.dev.yml   # local builds and Next.js hot reload
├── backend/
│   ├── docker-compose.yml   # legacy production entry point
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

## Production with Docker Compose

Run from the repository root. For a fresh installation, copy `.env.example` to `.env`, replace `PASSCODE` and `JWT_SECRET`, and set `FRONTEND_ORIGIN` to the exact origin seen by the browser. Keep existing credentials on upgrades. For private packages, sign in with `docker login ghcr.io` using an account with package read access.

```sh
docker compose config --quiet
docker compose up -d
docker compose ps
```

Open http://localhost:3000. The production ports bind to loopback. For remote access, point a reverse proxy or tunnel at `http://127.0.0.1:3000` and allow WebSocket upgrades. The frontend waits for backend readiness and proxies API requests and `/ws` to the backend.

To upgrade after a [GitHub Release](https://github.com/B-bsw/monitor-server/releases/latest), run `docker compose up -d` from the repository root. The root [docker-compose.yml](docker-compose.yml) uses `pull_policy: always` to check both GHCR `latest` tags on every run and recreate services whose images changed. The API and Docker proxy share the backend image. Only the legacy Compose file in `backend/` uses `GHCR_OWNER` and `MONITOR_VERSION`.

### Switching existing installations

- **Previously running development from root** — Run `docker compose -f docker-compose.dev.yml down` to free ports 3000 and 8000 before starting production. Production uses the existing `backend/data/` directory, including any previous local settings and history. Review these before exposing the dashboard.
- **Already running production from backend/** — The existing commands still work in that directory. To switch to the root project, first run `docker compose down` from `backend/`. From root, use `docker compose --env-file backend/.env up -d` to keep the existing credentials. Use the same flag on subsequent commands or merge the production settings into the root `.env`. Both production entry points share `backend/data/`, `backend/config.yaml`, `backend/certs/` and optional `backend/fleet.env`. Run only one at a time.

## Development with Docker Compose

From the repository root, configure the root `.env` for local use or pass `--env-file .env.dev` to each command to use separate credentials. Stop production first if using the same ports.

```sh
docker compose -f docker-compose.dev.yml up -d --build
docker compose -f docker-compose.dev.yml logs -f
docker compose -f docker-compose.dev.yml down
```

Next.js reloads frontend source changes automatically. After Go changes run `docker compose -f docker-compose.dev.yml up -d --build backend`. The development database starts empty in the persistent `dev-data` volume. Both modes read the same fleet configuration and certificates. Use a separate checkout for a different fleet.

## GitHub Actions

CI checks every branch push and pull request. Only a successful push to the current tip of `main` can publish. Allow the workflow token to write contents and packages and grant the repository access to any pre-existing GHCR packages. Package visibility is unchanged.

- Both `monitor-server-backend` and `monitor-server-frontend` support linux/amd64 and linux/arm64. Tags include `sha-<full-commit>`, a release version and `latest`.
- The first stable version is `v0.1.0`. Each subsequent release increments the highest stable Git tag's patch number. The [latest GitHub Release](https://github.com/B-bsw/monitor-server/releases/latest) includes generated notes, image digests, both Linux agent binaries and `SHA256SUMS`.
- CD stages images by commit, tests both architectures and verifies the draft assets before promotion. Rerunning a published commit skips publication. GHCR and GitHub Releases update separately. On publication failure the workflow attempts to restore previous latest digests. Check tags after an interrupted run or first-release failure, when no prior digest exists. Review any leftover draft before retrying.
- Releases do not restart production services. Use the Compose commands above to deploy.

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
| `NEXT_PUBLIC_WS_URL` | frontend | WebSocket base URL | same origin in Compose |
| `BACKEND_URL` | frontend | internal URL for Next.js rewrites | `http://backend:8000` |
| `PING_ALLOW_PRIVATE` | backend | allow authenticated host probes to private/LAN addresses | `false` |
| `HEALTH_ALLOW_PRIVATE` | backend | allow new health checks to reach private and loopback addresses | `false` |
| `TUYA_ALLOW_PRIVATE` | backend | allow the Tuya API to use a trusted LAN or loopback address | `false` |

## Select a machine

Use the machine picker to search by name, reported IP, machine ID or VMID. Each Proxmox cluster groups hosts, virtual machines and LXC containers. Standalone agents appear under **Linux servers**. Use the arrow keys and Enter to select a result, or Escape to close the list.

In **Settings → Machines**, set the shared **Default machine** and an optional **Local display name**. A blank name uses the reported hostname, with **Monitor Server** as the fallback for Docker IDs. Explicit machine links take priority. If the default machine is missing when the dashboard opens, it falls back to Local.

If you know which Proxmox host, VM or LXC runs Monitor, choose it under **Link Local to Proxmox**. The main picker then shows one entry. Switch between **Local** and **Proxmox** beside the picker. Each source keeps its own measurements, history, alerts and settings. If the linked machine disappears, Local returns to the list. Select **No link** to remove the association.

## Fleet inventory

In **All machines**, open **Containers** for Docker and Podman or **Storage** for Proxmox pools, allocations, mounts and disk health. Filter by cluster, host, machine type and status. **Issues only** highlights non-running containers, disks above 75% usage and failed SMART checks. Each tab refreshes every five seconds. See [agent requirements and how linked machines are counted](backend/docs/fleet.md#fleet-containers-and-storage).

## Customize the live dashboard

Open **Edit layout** on a local or remote Live dashboard. Choose Dashboard or TV and select **This machine** or **All machines** before changing anything. TV saves an independent layout used by TV mode.

Drag a grip, or focus it and use Space, the arrow keys and Space again. Select a width or hide a card with the eye button. Hidden cards can be restored from the editor. Phones stack cards and tablets use minimum widths without changing the saved desktop configuration.

**Save** applies the draft. **Cancel** discards it. **Reset** previews the inherited layout for one machine or the built-in layout for all machines. Save to confirm. Machine-specific layouts take priority over shared settings.

If the same release shows different cards in development and production, check the layout source in **Edit layout**. Development keeps settings in `dev-data` and production uses `backend/data/`. Updating the image preserves saved layouts. To follow the defaults again, select **Dashboard → This machine → Reset**, check the preview and click **Save**. A shared layout still takes precedence over the built-in layout.

## TV mode

Choose **TV mode** next to Edit layout or visit `/dashboard?tv=1`. Move the pointer, tap the screen or press a key to reveal the controls. They hide after five seconds. Use **Fullscreen** to fill a supported display, and **Exit TV mode** or Escape to return to Live. The browser can deny fullscreen or the optional screen wake lock without stopping playback.

Open **TV settings** in the bottom toolbar to add, order or remove machines. Leave the list empty to follow the starting machine, or turn off auto rotation to hold the first machine. Choose two or more machines for automatic rotation every 10, 15, 30, 60 or 120 seconds. The default is 30 seconds. Previous, next and pause are local controls. The shared order and interval are saved in SQLite. Reopen TV mode on other screens to apply changes.

TV mode uses the signed-in session and refreshes it every 30 minutes. Only use it on trusted displays. An unavailable machine keeps its time slot. The current status and sample age remain visible.

## Settings storage

Dashboard, TV, preferences, HTTP checks, notifications and power monitoring share `data/fleet.sqlite`. Keep the whole data volume persistent and protect backups. See [notification migration](backend/docs/notifications.md) and the [settings API](backend/docs/settings.md).

## Optional Tuya power monitoring

1. Open **Settings → Power Monitoring → Tuya**. Enter your API base URL, such as `https://tuya.example.com`, and its access key without the `Bearer` prefix. Omit `/docs` and `/devices`. The device's local key stays with the Tuya service. Use HTTPS when sending a key over the network.
2. Click **Test connection**, choose a smart plug and assign it to one machine. Use **Test reading** to verify the power DPS and divisor for your model. With the defaults, a raw value of 854 on DPS 19 gives 85.4 W.
3. Optionally enter a flat rate in THB/kWh. Turn on **Enable monitoring** and **Save**. The backend reads the plug every second, even when the dashboard is closed.
4. **Power** appears by default on the dashboard and shows dashes until it has a valid reading for that machine. A measured zero displays as `0.0 W`. To enable it in TV mode or restore a hidden card, open **Edit layout**, choose the appropriate profile, select **+ Power** and **Save**.

When upgrading from the original fixed endpoint or changing the API URL, re-enter the access key and save the assignment to resume polling. For a trusted private API, set `TUYA_ALLOW_PRIVATE=true` in your Compose environment and run `docker compose up -d`.

The card shows live watts and the last 60 seconds. Expand it for 24 hours of one-minute averages, daily and monthly kWh, and the percentage of elapsed time measured in Bangkok time. Gaps stay unmeasured. With a rate configured, the month-end estimate adds the projected cost for the remaining time at the measured average load to the cost recorded so far.

The backend stores the API token unencrypted in SQLite and never returns it in responses. Protect the data volume and backups. **Disconnect** removes the saved token and stops polling. Recorded totals stay associated with the plug and machine.

## HTTP health checks

Open **Settings → Health API** or select **Manage** on the local dashboard.
Add, edit, pause, resume or delete checks without restarting the server.
The backend imports `health_endpoints` from `backend/config.yaml` once into
`data/fleet.sqlite` (table `health_settings`). Later YAML changes have no effect,
even if you delete all checks. Keep the data volume across deployments.

Checks run from the backend using GET or HEAD with a five-second timeout.
HTTP 200–399 counts as healthy. Redirects are reported without following them.
For LAN or localhost checks, set `HEALTH_ALLOW_PRIVATE=true` and restart the
backend. Imported URLs retain their original access until the URL changes.
Only enable private access if you trust everyone who can edit checks.

Put credentials in request headers. URLs are visible to dashboard users.
Headers are stored in plaintext in SQLite and omitted from API responses.
Protect the database and backups. Leave the headers field blank to keep saved
values or enter `{}` to clear them. Changing the URL requires clearing or
replacing any saved headers.

## RAM speed

The Memory card shows firmware-configured transfer rates in MT/s. If only the
module rating is available, the card labels it as rated. A dash means the
machine did not expose a speed. Restart the backend or agent after changing RAM.
Rebuild remote Linux agents to report this field.

For Docker on Linux, if `/run/udev/data/+dmi:id` exists on the host, include
the read-only mount when deploying the backend from the project root.

```sh
docker compose -f docker-compose.yml -f docker-compose.ram.yml up -d
```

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

Configure ntfy in **Settings → Notifications** for sustained CPU, RAM, disk, load, and per-process alerts, including recovery messages. See [setup and deployment](backend/docs/notifications.md).

## Command palette

Press Cmd+K or Ctrl+K or tap Search to switch machines by name, ID or reported IP. Search in Thai or English. Use arrows and Enter to select, Escape to dismiss. Shortcuts leave form inputs alone.

## Disk health

Expand Disk on the live dashboard to inspect devices, partitions and mounted filesystems separately. Read and write throughput use decimal MB/s and IOPS from consecutive samples. A dash means the value is unavailable. A device can have multiple mounts or share storage with other devices, so capacities are displayed separately.

The backend and updated Linux agent use lsblk every minute and read SMART with smartctl every 15 minutes. Device type is inferred from Linux device names, model and rotation flags. NVMe wear uses Percentage Used when reported. SMART requires smartmontools and device access. Containers and guests may have limited visibility. No elevated privileges or device mounts are added. For host health, use the host agent. Older agents can still show mounted filesystems.

## Network details

Expand Network to select an interface and filter by type or link state. Choose All interfaces to include loopback. The summary counts physical links only, or one named interface when no physical links are identified. The compact list shows up to five interfaces. Details include addresses, link information, counters and a rolling 60-second traffic graph from live samples. Utilization uses reported link speed per direction. Interface drops do not measure end-to-end packet loss. Older agents may supply traffic only.

## CPU details

Expand CPU to view Cores, Overview and Temperature. The dashboard remembers expansion per machine. Overview uses the topology visible to the operating system. Frequency and cache labels refer to CPU 0. CPU time percentages use differences between consecutive samples and omit the first interval or a counter reset. The summary shows the hottest recognized CPU or SoC temperature. Missing readings stay unavailable.

Upgrade the Linux agent alongside the backend for detailed CPU and network fields. Proxmox guests without agents show only information reported by the API.
