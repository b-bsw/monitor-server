# ntfy notifications

Open **Settings → Notifications** and enter:

- **Base URL**: your ntfy server, e.g. `https://ntfy.sh` (HTTP is also supported for private installations; use HTTPS when sending tokens over a network).
- **Subscribe / topic**: a single topic name, e.g. `my-private-server-alerts`. Subscribe to the same server and topic in the ntfy mobile/web app. The dashboard publishes to this topic; it does not subscribe on your phone for you.
- **Access token**: optional ntfy bearer token with publish permission. A blank field keeps the stored token. “Remove saved token” clears it. Changing the base URL requires re-entering or clearing an existing token.

Save, then use **Send test**. The test uses the saved destination, works while alerts are paused, and reports ntfy HTTP/network errors. A successful response means ntfy accepted the message; device notification permissions/subscriptions must also be configured. Publication follows the [ntfy HTTP API](https://docs.ntfy.sh/publish/).

## Resource alerts

Enable alerts to evaluate cached metrics independently of browser sessions. Defaults:

| Rule | Threshold |
| --- | --- |
| CPU / RAM / each collected disk mount | 90% |
| 1-minute load / logical CPU count | 150% |
| CPU for any process | 90% of one core (multithreaded processes can exceed 100%) |
| RAM for any process | 25% of total system RAM |

Set any threshold to `0` to disable that rule. A condition must persist for 60 seconds by default; repeat notifications are limited to once per incident every 30 minutes. Related conditions are grouped into one message. Optional recovery notifications require usage to fall below 95% of the configured threshold (e.g. below 85.5% for a 90% threshold). Missing/failed metrics do not count as recovery. Process exits are not reported as recoveries; processes are identified by PID and creation time to distinguish PID reuse.

All readable processes are evaluated, including memory-heavy processes outside the dashboard's CPU top 20. CPU is measured between samples, not averaged over a process lifetime. The first sample establishes a baseline. OS permissions can prevent collection for individual processes. Disk alerts cover mounts visible to the existing disk collector; confirm the dashboard lists each filesystem you want to monitor.

Publishing has a 10-second timeout, rejects redirects, retries failures with backoff, and runs separately from metric collection. Alert state/cooldowns are in memory and restart on backend restart or settings save; settings persist in the `notification_settings` table of `data/fleet.sqlite` (mode `0600`) on the existing Compose volume. The first startup imports `data/notifications.json` once and leaves the original file unchanged as a backup. If the file is malformed, startup fails and the settings migration rolls back. Correct the file and restart. Later saves update SQLite only. Protect the database, WAL and backup files because the token is stored in plaintext. The API never returns it. Settings/status reads are authenticated and marked `no-store`.

## API

All routes require the existing dashboard JWT:

- `GET /api/notifications`: `{settings, has_token, last_success, last_error}`; never returns the token.
- `PUT /api/notifications`: full settings object, optional `token` (`null`/omitted keeps, `""` clears).
- `POST /api/notifications/test`: sends to saved settings; limited to three attempts per minute per client IP.

Delivery timestamps/errors are process-local, reflect tests and resource alerts, and refresh when settings are loaded/saved or a test succeeds.
