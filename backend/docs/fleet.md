# Proxmox and Linux monitoring

The dashboard opens the original live cards with the backend selected. Use the selector below the header to switch to a Proxmox node, VM, LXC or standalone Linux host. Select **Details** or **History** for that machine. **All machines** opens the inventory, storage and cluster views.
The local view keeps the original one-second feed, Docker refresh, ping and HTTP checks. It falls back to five-second HTTP polling without a WebSocket connection.
In Docker the backend sees its own network and mounts. Use a native agent to measure the host.
All dashboard logins share the same read access, including addresses and process names.

## Fleet containers and storage

Open **All machines → Containers** to search Docker and Podman by machine, name, ID, image or port. The runtime and machine ID distinguish repeated names. **Stopped** includes every non-running state. The Status column keeps the runtime's detailed status. Click a machine to open its report. The dashboard cannot start, stop or restart containers.

**All machines → Storage** separates Proxmox pools, reported allocations, mounted filesystems, guest or virtual devices and physical disks. QEMU allocations show capacity alone. For filesystem usage inside a guest, install the Linux agent there. Shared pools flagged by Proxmox appear once per cluster and storage ID, with their reporting hosts listed. Mounts can share backing storage, so capacity is never summed across rows. SMART values require device access and may be unavailable even if filesystem usage works.

Search and filters apply to the displayed counts. **Issues only** shows non-running containers, usage above 75% (red above 90%) or a failed SMART result. Use **Unavailable** to see missing probes separately. A machine can have live Docker data and missing Podman data at the same time. A successful empty container listing counts as zero. Stale inventory, stopped guests, disconnected agents and failed probes contribute no cached rows. The backend can list local Docker containers through its restricted proxy. Podman requires an agent and reports only containers visible to the service account.

The authenticated read-only endpoints `GET /api/overview/containers` and `GET /api/overview/storage` each return `nodes`. A node's `sources` maps successful sections to their machine IDs, even when empty arrays are omitted. Its `unavailable` map gives missing sections and reasons. Storage may include a top-level `pools` list. The selected tab polls its endpoint every five seconds. This refreshes the view of cached values. SMART retains its own collection interval.

When **Link Local to Proxmox** is configured, the linked machine represents both sources in these two views. A successful agent section wins, including an empty list. A fresh Local report can supply missing sections for a running target. A Local link opens the underlying Local report. If the linked target leaves the inventory, Local returns as a separate machine.

## Connect Proxmox

1. Manage nodes and guests in the Proxmox UI. Create a dedicated API token with audit access to the intended inventory. Check effective permissions for the user and token. No power, console or configuration privileges are needed by this client.
2. In `backend/config.yaml`, enable the example `clusters` entry for each independent cluster or standalone PVE server. Use one HTTPS origin per cluster. The ID is a permanent namespace and must use letters, digits, underscores or hyphens. The name `linux` is reserved.
3. For a private CA, copy its public certificate to `backend/certs/lab-ca.pem` and use the example container path. Omit `ca` when the system trust store already trusts the server. Use a hostname covered by the certificate.
4. Create `backend/fleet.env` with permissions 0600. Compose loads it on container creation. Use single quotes around values containing special characters. For a native backend export the same variables directly.

```dotenv
LAB_PVE_TOKEN='monitor@pve!dashboard=REPLACE_WITH_API_SECRET'
```

From the repository root, run `docker compose config --quiet` then `docker compose up -d`. Each run checks the latest release images on GHCR. Recreate the backend after changing credentials. Use a Compose version supporting optional env files.
Keep the backend behind HTTPS and route `/ws` with WebSocket upgrade support. Avoid logging query strings. Route `/api/agent/report` to the backend with an 8 MiB body limit.

Discovery reads `cluster/resources` every five seconds. Auxiliary cluster status, HA, replication, Ceph, backup jobs and recent tasks refresh about once a minute. Check Clusters for individual errors, including HTTP 403. Failed discovery preserves the last inventory marked stale. A successful response defines the visible inventory. Removing permissions can therefore hide a guest. A disappearance followed by reappearance starts a new history generation. Reusing a VMID between polls without a visible disappearance is indistinguishable from a rename. Rotate the old agent token before reusing that ID.

## Optional Linux agent

Use an agent for physical devices, services, processes, in-guest filesystems and sockets.
A guest needs no agent for the basic Proxmox view. On each target use a separate random secret generated with `openssl rand -hex 32`. Keep credentials out of templates.

- Add an entry under `agents` in the backend config and set its `token_env` variable in `fleet.env`.
- Use the ID displayed by discovery, such as `lab.qemu.100`, `lab.lxc.101` or `lab.node.pve1`. For a separate Linux host choose `linux.db`. The server maps each token to one ID. An undiscovered Proxmox target returns 409 until it appears.
- Download the matching Linux agent from [GitHub Releases](https://github.com/B-bsw/monitor-server/releases/latest), verify it with the release checksums and rename it to `monitor-agent`. Alternatively build on a development machine from `backend/`. Choose the architecture of the target.

```sh
CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o monitor-agent ./cmd/agent
# For ARM64 use GOARCH=arm64
```

Copy the binary and `install-agent.sh` to the target. Prepare a private `agent.env` file with mode 0600 containing the same random value used on the server for this agent.

```dotenv
MONITOR_URL=https://monitor.example.net
MONITOR_TOKEN=REPLACE_WITH_THIS_MACHINES_RANDOM_SECRET
```

```sh
sudo sh install-agent.sh ./monitor-agent ./agent.env
sudo journalctl -u monitor-agent -n 30
```

The installer creates a dedicated account and replaces its environment file. It detects systemd or OpenRC and starts the appropriate service. On OpenRC use `rc-service monitor-agent status` instead of journalctl. For other init systems the installer prints the command to supervise. For minimal systems without account management tools, run the binary directly as an unprivileged user with a private file owned by that user.

```sh
./monitor-agent --env-file ./agent.env
```

A standalone Linux machine needs only an entry under `agents` such as `linux.db` and its token. Leave `clusters` unset. The dashboard hides Proxmox-specific tabs and lists Linux mounts under Storage. Core CPU, memory, filesystem, process and socket collection uses Linux kernel interfaces independently of Docker, Proxmox and the init system.

The target must trust the HTTPS certificate. The agent sends outbound reports every five seconds and opens no inbound port. It retries on the next cycle. A missing report for more than 20 seconds marks the agent disconnected.

### Visibility and permissions

- Process ownership and I/O depend on procfs visibility. A missing owner can appear as PID 0. The agent reads its own network namespace. Docker published bindings are separate from socket listeners. Short-lived connections can be missed between ten-second samples.
- The Compose backend uses an isolated Unix socket proxy allowing ping and container listing only. The native agent supports a separately managed Docker endpoint via `DOCKER_HOST`. Limit it to ping, list, and optionally inspect and one-shot stats. Protect inspection access because it may expose configuration. Avoid granting the service account direct unrestricted Docker access. Podman shows containers visible to the service user.
- Optional tools include `lsblk`, `ip`, `lvs`, `smartctl`, `zpool`, `zfs`, `ceph`, `systemctl`, `journalctl`, `podman` and `apt`. Install only relevant tools. Device and journal access need separate permissions. Check Summary and Diagnostics for unavailable data. SMART refreshes every 15 minutes. The agent checks local package indexes every six hours using apk, apt, dnf, yum, pacman or zypper when available. Counts depend on cache freshness. The reboot flag uses the Debian marker.
- Storage diagnostics distinguish physical devices, filesystems, logical volumes and pools. Avoid summing overlapping layers. Forecasts use the observed percentage change across the selected time range with at least six hours and 300 samples.

## History and alerts

SQLite uses WAL in `data/fleet.sqlite`. Keep it on local persistent storage, protect the directory and include SQLite state when backing up. Stop the backend before copying files or use a SQLite-aware backup. Cleanup runs hourly and on startup. Summaries retain seven days. Connection sessions are grouped by endpoints, protocol, state and owner, with one-minute checkpoints and a 24-hour query window. Times are approximate. Reports above 8 MiB or 50,000 connections are rejected. Check disk growth under your workload before scaling.

Configure ntfy in Settings. The Alerts tab lists current threshold crossings. Notification delivery uses sustained duration, cooldown and recovery rules. List guests that should stay running in `expected`. Child outage notices are suppressed when their node is offline. Port changes compare with the first observed set after server startup. Backup warnings use the latest completed visible vzdump task per node and task ID and a 48-hour age limit. No backup conclusion can be drawn if the task has aged out of the API. TLS checks use the configured host:port pairs and warn within 14 days of expiry.

## Verification

Check inventory against Proxmox, migrate a test guest, and confirm that its history follows its ID. Compare local listeners with `ss -lntu` and devices with `lsblk`. Check agent service memory with `systemctl status monitor-agent` under representative load. The 100-machine test exercises a synthetic inventory and SQLite writes. Sustained throughput, seven-day disk usage and the 30 MB agent target require measurements on the deployment.
