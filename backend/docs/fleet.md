# Beszel deployment and migration

Monitor uses the [Snapshot API](https://api-beszel.b-bsw.com/openapi.json) for all machines, including the system hosting Monitor. Keep Beszel and its agents running. The old Monitor agent and the direct Proxmox integration are retired.

## Upgrade the root Compose installation

1. Record the current release, image digests and project name with `docker compose ls`, `docker compose images` and `docker compose config --images`. Save the old Compose files, override, environment, certificates and configuration privately. Check the actual backend mount for `/app/data`. Stop the old stack with `docker compose stop` and back up that entire directory including SQLite sidecars and passkeys. Keep a matching copy of both old images or their immutable references for rollback.
2. Install the new release files. Move any legacy `docker-compose.override.yml` outside the Compose directory after backing it up. An old override can hide frontend behind a profile, start a locally built dashboard, or restore host mounts. Remove the RAM overlay from any COMPOSE_FILE setting. The root file keeps project name `monitor-server-prod` and data path `./backend/data`. Preserve the existing secrets and the project's data path.
3. Set the browser binding and allowed origins in the existing root `.env`. The defaults bind to loopback. For a LAN frontend behind a TLS proxy, adapt this example to the server.

```dotenv
FRONTEND_BIND=192.168.1.56
FRONTEND_PORT=3000
FRONTEND_ORIGIN=http://192.168.1.56:3000,https://server.b-bsw.com
PASSKEY_RPID=server.b-bsw.com
PASSKEY_ORIGIN=https://server.b-bsw.com
```

4. Check the merged configuration. Expect exactly backend and frontend and the two release images. Remove orphans only after confirming they belong to this project.

```sh
docker compose config --services
docker compose config --images
docker compose pull
docker compose up -d --remove-orphans
docker compose ps
```

5. Verify login, then set the base URL and token in **Settings → Beszel**. Test the connection, choose a primary machine and save. Verify Health checks, Ping and notification settings. Reselect the machine for the existing plug in **Power Monitoring → Tuya**, enable it and save. Old assignments pause until reassigned. Review shared, per-machine and TV layouts. History and preferences use a new namespace. Existing records stay in SQLite without automatic name-based matching.
6. After confirming the new inventory, disable only the legacy service on each machine where it was installed. For systemd run `sudo systemctl disable --now monitor-agent.service`. For OpenRC run `sudo rc-service monitor-agent stop` and `sudo rc-update del monitor-agent default`. Once rollback is no longer needed, retire its unit, binary at `/usr/local/bin/monitor-agent`, private `/etc/monitor-agent.env`, unused Monitor credentials and old Proxmox API tokens. Leave `beszel-agent` running.

For rollback, stop the new project. Restore the previous Compose files, override, configuration and exact images. Restore the backed-up data directory while stopped, keeping the newer directory separately. Start the prior stack using pinned previous images and re-enable any retired services needed by that version. Restoring the backup excludes settings and samples written after the backup.

## Data contract

- One backend issues a read-only request every six seconds. Live views share cached responses through authenticated `/ws?view=overview` at one-second intervals. HTTP requests to `/api/overview`, `/api/nodes`, `/api/nodes/:id`, `/api/overview/containers` and `/api/overview/storage` use the same cache. The two inventory endpoints return the overview shape.
- IDs are `beszel.<id>`. Suffixes `-Host`, `-VM101` and `-CT100` label Host, VM and LXC. Other systems use Linux. No hierarchy is inferred. A name change preserves history.
- System and Docker samples expire independently according to `stale_after_seconds`. Partial readings keep available fields. Null is unknown. Docker `not_reported` cannot establish whether containers are running. A failed request preserves prior values only until expiry.
- Disk capacity is the primary filesystem in GiB. Use the reported percentage directly and avoid summing host and guest capacities. RAM uses bytes, Docker memory uses MiB and network rates use bytes per second.
- History at `/api/nodes/:id/history?hours=24` accepts 1, 6, 24 or 168 hours. The local metrics, services, Docker refresh, agent report, cluster, port and connection archive endpoints are retired.
- See [settings](settings.md) and [notifications](notifications.md) for credentials, rate limits and alert rules.
