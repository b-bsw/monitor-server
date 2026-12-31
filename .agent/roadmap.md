# Monitor Server roadmap

## Beszel Live and uptime — Completed

1. Completed — Shared SSE connection, independent /live fallback, per-endpoint quotas and machine and Docker merging. Race tests passed for the Beszel and handler packages.
2. Completed — Nullable uptime and source labels across inventory, Live, Details, TV and settings. Targeted Go tests, 25 frontend tests, app and demo type checks and lint passed.
3. Completed — Rolling 60-second charts, minute history, independent alert clocks, TV header, demo and docs. Verified Go tests, race detection, vet, Linux amd64 and arm64 builds, 27 frontend tests, both type checks, lint and production build. Tested SSE recovery against a simulated HTTPS server and the UI at five widths with demo readings. A local production build with simulated WebSocket messages covered reboot, machine down, Snapshot fallback and settings. No real credentials used. Real remote uptime depends on the upstream service supplying uptime_seconds.

## All machines card grid — Completed

The fleet opens in a responsive grid with per-machine alerts and shortcuts. Cards and the table share search and filters. Verified nine demo machines at five widths, navigation and filters on desktop and mobile, and missing, stale and down states with simulated readings. Verified card navigation, scroll reset and browser history in a local production build. All 23 frontend tests, both type checks, lint and the production build passed.

## Shared Local and Beszel dashboard — Completed

Local and snapshot views share resource cards and row order. The machine picker and Beszel settings provide direct access to All machines, preserving the stored primary. Verified all nine demo systems at four widths, TV, drill-down, layout reset and settings persistence in an isolated Compose project using simulated snapshots. Frontend unit tests, type checks, lint and production build passed.

## Standalone dashboard — Completed

New installations open Local. The optional Beszel switch preserves saved credentials. Verified the mode switch, failed connection handling, layout save and reset, History, Alerts, TV and desktop and mobile views in an isolated Compose stack. Backend tests, race detection, vet, Linux amd64 and arm64 builds, frontend tests, type checks, lint and the production build passed.

## Beszel migration — Completed in seven phases

Beszel supplies fleet monitoring. The follow-up standalone mode restores Local as the default for new installations. Existing Beszel connections stay active. Older collector-specific phases below are historical. See backend/docs/fleet.md for migration.

Work on one phase at a time. Status transitions are Pending → In Progress → Testing → Completed. Update this file and the memory index, record verification, make one Git commit per completed phase and stop at each delivery boundary.

## 1. Settings SQLite — Completed
- [x] Use fleet.sqlite with WAL, transactional migrations and version checks.
- [x] Import notifications.json once, preserve token and backup, keep notification and health contracts. Leave credentials, passkeys and system configuration in place.
- [x] Add authenticated preferences, default/TV layouts with per-node overrides and reset, and TV settings endpoints.
- [x] Verify restart, conflicts, rollback, authentication and notification delivery.

Verification passed with temporary SQLite databases and a local ntfy test server, including import, rollback, restart, conflicts, redaction and reset. Go tests, race tests, vet, TypeScript, lint and the Next.js build passed. Chromium saved notification settings twice at all eight target widths using mocked responses. Production data was not migrated during testing.

## 2. Customizable Dashboard — Completed
- [x] Add shadcn and dnd-kit edit mode with pointer, keyboard and touch reorder, visibility, widths, save, cancel and reset.
- [x] Use a 12-column grid with 3/4/6/8/12 spans, tablet minimums, single-column mobile, full-row expansions and the original defaults. Reflow unavailable cards without losing configuration.
- [x] Resolve node override → shared profile → built-in layout. Separate normal and TV. Honor existing per-machine CPU expansion preferences.
- [x] Verify persistence, machine switching and layout restoration.

Verification passed for layout model tests, TypeScript, ESLint, production build and the existing SQLite settings and rollback tests. Chromium with simulated metrics and settings checked all eight widths, pointer/touch/keyboard reorder, expansion placement, save, cancel, conflict, reset, reload, TV isolation and switching machines. No production changes.

## 3. Fullscreen / TV Mode — Completed
- [x] Add /dashboard?tv=1 with optional browser fullscreen and Wake Lock, hiding the normal header and navigation.
- [x] Single machine or ordered rotation at 10/15/30/60/120 seconds, default 30. Show time, machine, connectivity and freshness. Include offline machines.
- [x] Auto-hide controls after 5s, previous/next, pause/resume, Escape. Renew authenticated sessions and return to login on failure.
- [x] Verify TV layout, browser fallback and subscription cleanup on rotation.

Verification passed for lint, TypeScript, production build, layout tests and the SQLite settings test. Chromium exercised the standalone Next.js build at all eight target widths with mocked APIs and sockets. Scenarios included rotation through offline machines, ordering, pause, navigation, auto-hide, native fullscreen and fallback, simulated wake lock cleanup and failed session renewal. No long-running test on a physical TV.

## 4. Command Palette — Completed
- [x] Add accessible shadcn Command/Dialog on authenticated screens. Support Cmd/Ctrl+K, arrows, Enter, Escape and touch.
- [x] Search in Thai and English by machine name, ID, known IP and menu. Include relevant navigation, monitoring, settings and display actions only.
- [x] Verify focus handling and forms. No machine or service control.

Go tests, race tests, vet, layout tests, TypeScript, lint and production build passed. Chromium exercised IP search, Thai keywords, keyboard shortcuts, touch and editing at all eight widths with mocked APIs. Settings form focus and arrow navigation passed at 390px.

## 5. Disk Health — Completed
- [x] Expand Disk with model, device type, capacity, filesystems, inodes, SMART, temperature, hours, standard wear, throughput and IOPS.
- [x] Reuse agent probes and add optional disk_health for local and agent data. Separate disks, partitions and filesystems. Inventory every minute, SMART every 15 minutes, rates from elapsed time.
- [x] Test SATA, NVMe, multiple disks, virtual storage, missing tools and permissions. Preserve SMART alerts.

Go tests, race tests, vet, Linux cross-build, layout tests, TypeScript, lint and production build passed. Simulated probes covered SATA, NVMe, virtual disks, missing tools, denied access and counter resets. Chromium verified local and agent expansions, concurrent CPU details and a Proxmox guest without an agent at all eight widths with mocked responses. No physical disk or live Proxmox verification.

## 6. Network Details — Completed
- [x] Add interface selection and filters, address, link, MTU, traffic, totals, errors, drops, utilization and 60s graphs.
- [x] Reuse agent interfaces and counters, extend local fields. Hide loopback by default, handle physical, virtual, VLAN, Proxmox and Docker bridges without double counting.
- [x] Test resets, switching and disconnects. Distinguish drops from packet loss.

Go tests, race detector, vet, Linux cross-build, layout tests, TypeScript, lint and production build passed. Chromium at all eight widths exercised local and agent views with mocked samples, graph updates, interface changes, loss and return of interfaces, bridge and loopback filters. No live Proxmox traffic was used.

## 7. CPU Details — Completed
- [x] Extend existing expansion with Overview, Cores and Temperature tabs. Include model, architecture, topology, caches, frequency, sensors and CPU time deltas.
- [x] Cache static hardware data. Keep current charts and expansion preferences. Report only guest-visible data.
- [x] Verify 1–256 logical CPUs, multi-socket, ARM, VM and missing sensors.

Go tests, race detector, vet, Linux amd64 and arm64 cross-builds, layout tests, TypeScript, lint and production build passed. Tests covered multi-socket and ARM topology, counter resets and sensor filtering. Chromium at all eight widths exercised 1 and 256 logical CPUs, a guest without an agent, missing sensors and expansion after reload with mocked data. No physical server verification.

## 8. Tuya Power Monitoring — Completed
- [x] Connect to a configurable TinyTuya URL with a server-side bearer token, test devices and readings, and bind one plug to one machine.
- [x] Collect watts every second and persist minute, day and month aggregates with coverage in Bangkok time.
- [x] Show Power by default on Dashboard with empty values until valid data arrives. Keep TV optional. Include 60-second and 24-hour graphs and optional THB estimates.
- [x] Verify redaction, outages, restart, layout compatibility and responsive rendering.

Go tests, race detector, vet, layout tests, TypeScript, lint, production build and Linux arm64 Docker smoke checks passed. Tests covered credential redaction, version conflicts, restart, interval gaps, Bangkok month boundaries, retention and cost estimates. Chromium exercised setup, Dashboard and TV profiles, offline recovery and disconnect with a simulated Tuya service and temporary SQLite database. Responsive checks passed at all eight target widths. No physical plug or production credentials were used.

Follow-up checks covered custom API paths, key isolation, missing settings, measured zero and recovery. Both Compose stacks served authenticated HTTP and WebSocket traffic through the frontend using local images. CI now checks that frontend, backend and docker-proxy are included in both default service lists.

## Quality gates
- Preserve shadcn, Tailwind, pure black, 2px white/8 borders, 48px header, 16px gaps, full-width responsive rows with equal card heights, line-only graphs and all loading/error/stale states.
- Keep collectors read-only, bounded and compatible with older agents. Reuse API/WebSocket paths. Do not increase privileges or add high-resolution history.
- Run applicable Go tests, race detector, vet, TypeScript, lint and production build. For changed screens check Chromium at 320/390/640/768/1024/1440/1920/2560px, hydration and regressions.
