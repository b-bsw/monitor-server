# ntfy notifications

Open **Settings → Notifications** and enter:

- **Base URL**: your ntfy server, e.g. `https://ntfy.sh` (HTTP is also supported for private installations; use HTTPS when sending tokens over a network).
- **Subscribe / topic**: a single topic name, e.g. `my-private-server-alerts`. Subscribe to the same server and topic in the ntfy mobile/web app. The dashboard publishes to this topic; it does not subscribe on your phone for you.
- **Access token**: optional ntfy bearer token with publish permission. A blank field keeps the stored token. “Remove saved token” clears it. Changing the base URL requires re-entering or clearing an existing token.

Save, then use **Send test**. The test uses the saved destination, works while alerts are paused, and reports ntfy HTTP/network errors. A successful response means ntfy accepted the message; device notification permissions/subscriptions must also be configured. Publication follows the [ntfy HTTP API](https://docs.ntfy.sh/publish/).

## Resource alerts

Enable alerts to evaluate CPU, RAM and the highest filesystem usage in Local mode. Beszel uses each reporting machine’s primary disk. Each threshold defaults to 90%. Set it to zero to disable that rule. Beszel also reports explicit machine down and Docker unhealthy states. Recovery needs an explicit up or healthy status, or usage below 95% of the limit.

**CPU temperature** is optional. Set `cpu_temperature_c` to a positive threshold in °C in Settings. Zero disables it and is the default for both new and existing installations. This rule uses the Local CPU reading or Beszel's `cpu.temperature_c`. A shared Proxmox temperature triggers one incident on the physical host. Guests show that same incident in their alert menus. The dashboard's Normal, Warm and Hot colors are independent of the configured alert threshold.

The default sustained period is 60 seconds and the cooldown is 30 minutes. Each new measurement contributes once. Hub status uses the generation time of the latest valid explicit status. CPU, RAM and disk use the active sample's own timestamp and expiry. Docker health always uses the snapshot timestamp, so per-second usage updates cannot prolong an unhealthy observation. Missing, stale or unreported data and absent Docker health checks cannot trigger recovery. The dashboard lists current violations before the sustained period elapses.

Publishing has a 10-second timeout, rejects redirects, retries failures with backoff, and runs separately from metric collection. Alert state/cooldowns are in memory and restart on backend restart or settings save; settings persist in the `notification_settings` table of `data/fleet.sqlite` (mode `0600`) on the existing Compose volume. The first startup imports `data/notifications.json` once and leaves the original file unchanged as a backup. If the file is malformed, startup fails and the settings migration rolls back. Correct the file and restart. Later saves update SQLite only. Protect the database, WAL and backup files because the token is stored in plaintext. The API never returns it. Settings/status reads are authenticated and marked `no-store`.

## API

All routes require the existing dashboard JWT:

- `GET /api/notifications`: `{settings, has_token, last_success, last_error}`; never returns the token.
- `PUT /api/notifications`: full settings object, optional `token` (`null`/omitted keeps, `""` clears).
- `POST /api/notifications/test`: sends to saved settings; limited to three attempts per minute per client IP.

Delivery timestamps/errors are process-local, reflect tests and resource alerts, and refresh when settings are loaded/saved or a test succeeds.
