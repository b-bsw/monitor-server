# Server Monitor

A read-only dashboard for a single Linux machine or a fleet. New installations open **Local** immediately. Proxmox, VMs and external agents are optional. The Go backend samples local resources once per second. Enable the [Beszel Monitor API](https://api-beszel.b-bsw.com/docs) for multiple machines.

Local shows uptime, CPU cores, memory, network interfaces, filesystems and processes alongside Health, Ping and optional Tuya power. In Docker, the backend sees only resources exposed to its container. The supplied Compose files mount no host system directories or Docker socket. Run the backend directly on the machine for host process and network visibility. A native backend can optionally list containers through an explicitly configured local Unix socket in `DOCKER_HOST`.

## Production with Docker Compose

**Upgrading an existing installation?** Read the [migration and rollback guide](backend/docs/fleet.md) before updating. An existing Beszel connection stays enabled after an upgrade.

1. For a new installation, copy `.env.example` to `.env`. Set a strong `PASSCODE`, a random `JWT_SECRET` of at least 32 bytes and the exact public `FRONTEND_ORIGIN`.
2. Run `docker compose up -d` from the repository root. This pulls the latest released backend and frontend from GHCR. The backend stores its database and passkeys in `./backend/data`. The frontend waits for backend readiness even before Beszel is configured.
3. Open http://localhost:3000 or your configured frontend origin. Sign in to use Local. For multiple machines, open **Settings → Beszel**, turn on the switch and enter the HTTPS base URL (for example `https://api-beszel.b-bsw.com`) and the raw token. Click **Test connection**, select the primary machine and **Save**.
4. In the dashboard machine picker, choose **All machines** to compare readings or filter **Containers** and **Storage**. You can also use **View all machines** in Beszel settings after choosing a primary machine. Both shortcuts keep your saved primary machine. Use ⌘K or Ctrl+K to switch machines, edit layouts and open settings.

**All machines** opens in card view. Select a card for Live, the bell for that machine’s active alerts, or the three-dot menu for Details, History and available Containers. Search by name or ID and filter by type or status. Switching between cards and the table keeps your filters.

The default Live layout uses the same card order on Local, hosts, VMs and LXC guests. Beszel shows machine identity, uptime, data source and the latest sample time in the top row. Select **CPU**, **Memory** or **Disk** to expand live details below its row. Select the card again or use the up arrow to collapse it. Each panel opens independently and includes **History** for that machine and metric. [Beszel v1.3](backend/docs/beszel-hardware.md) also reports per-core readings, memory speed and cache, swap, mount details, inodes and disk read/write rates when available. VM and LXC memory speeds labelled **Proxmox host** come from the host. The Beszel Network card opens history and Docker opens the container list. Health and Ping measure the Monitor backend and appear on the primary dashboard. Saved custom layouts keep their order. Use **Edit layout → Reset → Save** to restore the default layout.

With Beszel v1.4, **Live** and **All machines** show the Proxmox host that measured a VM or LXC's CPU temperature. Open **CPU → Temperature** for the physical core sensors, host sample time and a link to the host. **Cores** still shows the guest's logical CPU usage.

To return to Local, turn off **Settings → Beszel** and click **Save**. This stops polling and retains the URL, token and primary machine in SQLite. A connection failure while Beszel is enabled keeps the dashboard in Beszel mode.

With Beszel enabled, the backend shares one `/v1/stream` connection across all viewers. Machines shared with the Beszel Live account normally update once per second. During reconnection the backend polls `/v1/live` every second. It also checks `/v1/snapshot` every six seconds for Docker status, health and fallback readings. **Settings → Beszel** displays the current transport and last successful updates.

**Live** charts build up to 60 seconds of samples in the browser. **Snapshot** marks machines using the slower feed. Charts for those machines use hourly history. When a source expires, Monitor switches to a valid snapshot or marks the data stale. SQLite stores the first valid reading per machine per minute for seven days.

**Uptime** shows the Local OS reading or the optional `systems[].uptime_seconds` from Beszel. A dash means uptime was unavailable, expired or the machine was down. The demo uses simulated values.

For a later release, run `docker compose pull` followed by `docker compose up -d`. Running containers do not update automatically. The alternative `backend/docker-compose.yml` supports `MONITOR_VERSION` and `GHCR_OWNER` for installations using that directory.

## Development

Use `docker compose -f docker-compose.dev.yml up -d --build` with the same required environment variables. This builds both services locally and gives the frontend hot reload. Rebuild after Go changes. The named development volume stays separate from production. Both stacks use the same default ports, so stop one or change the published ports.

Without Compose, run `go run .` in `backend/` and `bun install --frozen-lockfile` then `bun run dev` in `frontend/`. For a standalone preview run `bun run demo` in `frontend/` and open http://127.0.0.1:3001.

## GitHub Actions

CI tests both components and smoke-tests the images on every branch. Branch pushes, including pushes to `main`, run CI only. To release a commit, push a new stable version tag (replace the example version with an unused one).

```sh
git tag -a v1.2.3 -m "Release v1.2.3"
git push origin refs/tags/v1.2.3
```

CD runs CI against the tagged commit before publishing. It uses the exact `vX.Y.Z` tag for both GHCR images and the GitHub Release, and updates `latest` after verifying the Linux amd64 and arm64 images. Moving or deleting a tag does not publish a release. Published tags are skipped on reruns. Release publication does not connect to a deployment host.

## Environment variables

| Var | Where | Meaning | Default |
|-----|-------|---------|---------|
| `PASSCODE` | backend | login passcode | — (required) |
| `JWT_SECRET` | backend | HS256 signing key, min 32 chars | — (required) |
| `FRONTEND_ORIGIN` | backend | allowed CORS and WebSocket origins | required in production |
| `PASSKEY_RPID` / `PASSKEY_ORIGIN` | backend | WebAuthn passkey config | `localhost` / `http://localhost:3000` — see [`backend/docs/passkey.md`](backend/docs/passkey.md) |
| `FRONTEND_BIND` | compose | interface for browser access | `127.0.0.1` |
| `BACKEND_PORT` / `FRONTEND_PORT` | compose | exposed ports | `8000` / `3000` |
| `NEXT_PUBLIC_API_URL` | frontend | public backend URL (for non-Docker/Vercel deploys) | same-origin rewrite |
| `NEXT_PUBLIC_WS_URL` | frontend | WebSocket base URL | same origin in Compose |
| `BACKEND_URL` | frontend | internal URL for Next.js rewrites | `http://backend:8000` |
| `PING_ALLOW_PRIVATE` | backend | allow authenticated host probes to private/LAN addresses | `false` |
| `HEALTH_ALLOW_PRIVATE` | backend | allow new health checks to reach private and loopback addresses | `false` |
| `TUYA_ALLOW_PRIVATE` | backend | allow the Tuya API to use a trusted LAN or loopback address | `false` |

## Customize the live dashboard

Open **Edit layout** on a Live dashboard. Choose Dashboard or TV and select **This machine** or **All machines** before changing anything. TV saves an independent layout used by TV mode.

Drag a grip, or focus it and use Space, the arrow keys and Space again. Select a width or hide a card with the eye button. Hidden cards can be restored from the editor. Phones stack cards and tablets use minimum widths without changing the saved desktop configuration.

**Save** applies the draft. **Cancel** discards it. **Reset** previews the inherited layout for one machine or the built-in layout for all machines. Save to confirm. Machine-specific layouts take priority over shared settings.

If the same release shows different cards in development and production, check the layout source in **Edit layout**. Development keeps settings in `dev-data` and production uses `backend/data/`. Updating the image preserves saved layouts. To follow the defaults again, select **Dashboard → This machine → Reset**, check the preview and click **Save**. A shared layout still takes precedence over the built-in layout.

## TV mode

Choose **TV mode** next to Edit layout or visit `/dashboard?tv=1`. Move the pointer, tap the screen or press a key to reveal the controls. They hide after five seconds. Use **Fullscreen** to fill a supported display, and **Exit TV mode** or Escape to return to Live. The browser can deny fullscreen or the optional screen wake lock without stopping playback.

Open **TV settings** in the bottom toolbar to add, order or remove machines. Leave the list empty to follow the starting machine, or turn off auto rotation to hold the first machine. Choose two or more machines for automatic rotation every 10, 15, 30, 60 or 120 seconds. The default is 30 seconds. Previous, next and pause are local controls. The shared order and interval are saved in SQLite. Reopen TV mode on other screens to apply changes.

TV mode uses the signed-in session and refreshes it every 30 minutes. Only use it on trusted displays. An unavailable machine keeps its time slot. The current status and sample age remain visible.

## Settings storage

Beszel, Dashboard, TV, preferences, HTTP checks, notifications and power monitoring share `data/fleet.sqlite`. Keep the whole data volume persistent and protect backups. See [notification migration](backend/docs/notifications.md) and the [settings API](backend/docs/settings.md).

## Optional Tuya power monitoring

1. Open **Settings → Power Monitoring → Tuya**. Enter your API base URL, such as `https://tuya.example.com`, and its access key without the `Bearer` prefix. Omit `/docs` and `/devices`. The device's local key stays with the Tuya service. Use HTTPS when sending a key over the network.
2. Click **Test connection**, choose a smart plug and assign it to one machine. Use **Test reading** to verify the power DPS and divisor for your model. With the defaults, a raw value of 854 on DPS 19 gives 85.4 W.
3. Optionally enter a flat rate in THB/kWh. Turn on **Enable monitoring** and **Save**. The backend reads the plug every second, even when the dashboard is closed.
4. **Power** appears by default on the dashboard and shows dashes until it has a valid reading for that machine. A measured zero displays as `0.0 W`. To enable it in TV mode or restore a hidden card, open **Edit layout**, choose the appropriate profile, select **+ Power** and **Save**.

When upgrading from the original fixed endpoint or changing the API URL, re-enter the access key and save the assignment to resume polling. For a trusted private API, set `TUYA_ALLOW_PRIVATE=true` in your Compose environment and run `docker compose up -d`.

The card shows live watts and the last 60 seconds. Expand it for 24 hours of one-minute averages, daily and monthly kWh, and the percentage of elapsed time measured in Bangkok time. Gaps stay unmeasured. With a rate configured, the month-end estimate adds the projected cost for the remaining time at the measured average load to the cost recorded so far.

The backend stores the API token unencrypted in SQLite and never returns it in responses. Protect the data volume and backups. **Disconnect** removes the saved token and stops polling. Recorded totals stay associated with the plug and machine.

## HTTP health checks

Open **Settings → Health API** or select **Manage** on the primary dashboard.
Add, edit, pause, resume or delete checks without restarting the server.
A fresh Compose installation starts with no checks. A native installation can seed `health_endpoints` from `backend/config.yaml` once into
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
