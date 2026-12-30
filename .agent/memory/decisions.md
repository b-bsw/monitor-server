---
name: session-decisions
description: Design decisions and tradeoffs across all sessions
metadata:
  type: project
---

# Design Decisions

## Shared Live dashboard

Use the same card components for local and remote readings. The Beszel machine strip replaces the Local uptime row with identity, machine status, sample freshness, time and Docker coverage. Only show backend Health and Ping on the primary dashboard, or in the overview when no primary is available. Prefer available snapshot data and omit unavailable hardware metrics. Keep dashboard navigation separate from choosing a saved primary in Settings.

## Optional Beszel

New installations use a single Local dashboard without a machine picker. Keep saved Beszel connections enabled during upgrades and use an explicit switch in Settings to change sources. Retain credentials when disabled. A network failure must never substitute local readings for the selected remote machine. Keep the old SQLite history intact and isolate new Local history from Beszel samples.

## TV playback

Keep only the active machine mounted, keyed by ID. Reuse LocalDashboard and MachineCards with the TV profile. Keep offline slots, pause rotation while configuring and release subscriptions on navigation. The screen lock and native fullscreen are optional. Normal layout and TV placement remain independent.

## Customizable dashboards

Keep persisted card order and span independent of viewport and available machine data. Render missing panels as placeholders in the shared editor. Omit them from normal dashboards while preserving their settings. Derive row boundaries using the same spans as the grid so the core expansion follows the CPU row after sorting. Save is the only mutation, including reset. Use the layout API revision and leave conflicting drafts intact until explicitly discarded.

## SQLite settings
The notification worker starts after settings migration on the fleet connection. Legacy notification clients can omit the version. The current UI supplies it to reject stale changes. Dashboard resets store a null payload and advance the revision so old editors cannot recreate removed layouts. Versions track the target scope even when values are inherited.

## Live per-core CPU usage

Sample logical processors once per collection interval, since gopsutil maintains per-process CPU deltas. Local fleet reports reuse cached samples. Proxmox resources without an agent retain aggregate usage only. The expandable grid uses up to eight columns and scrolls at half the viewport height.

## Editable HTTP health checks (2026-12-13)

The authenticated /api/health-endpoints routes in handlers/health_endpoints.go store versioned settings in fleet.sqlite. Seed from YAML only when the settings row is missing. New URLs follow HEALTH_ALLOW_PRIVATE at dial time. Never return custom header values or carry them to a changed URL. Changes trigger service collection. /healthz remains independent.

## Fleet monitoring and common UI (2026-12-13)

The default view remains the local live dashboard. Fleet inventory, individual hosts and history use the same page frame. The original header occupies layout space because an absolute header and per-page padding caused overlap. Live cards share the height of the tallest card in their row. Auto-sized rows avoid forcing the same height across the dashboard. Mobile preserves the original reading order.

Proxmox owns its inventory. Linux agents are optional and expose only the data accessible to their service accounts. No process termination endpoint or control remains. The older single-server, process control and floating-header entries below describe superseded implementations.

## Docker manual refresh (2026-10-07)

- Serialize automatic services collection (including startup) and manual Docker collection through cache publication with a dedicated mutex; cache readers remain unblocked during Docker I/O. Publish new maps and error maps rather than mutating snapshots held by REST/WS readers.
- Keep automatic services updates every 5 seconds. Manual Refresh collects Docker with its existing 5-second timeout, updates only Docker fields, and retains other services/errors. Failures preserve cached containers and show a retryable local UI error.
- Add `docker_revision` to services and the Refresh response alongside `containers`: backend serialization alone cannot order HTTP responses against WebSocket deliveries. The frontend preserves newer Docker data when an older snapshot arrives. Revisions use Unix microseconds (exactly representable in JavaScript) with a monotonic fallback per cache, so ordinary server restarts do not reset the sequence.
- The button uses a custom tooltip visible on hover/keyboard focus, an accessible name, a disabled/spinning loading state, and a synchronous ref guard against duplicate requests. Shared services state drives both Docker counts and overall system health.


## ntfy notifications (2026-09-22)

- Add persisted, authenticated ntfy settings and server-side resource alerts with sustained thresholds, cooldown, and recovery messages. Keep the pure-black visual language and existing dashboard layout.
- Interpret the requested subscribe input as the ntfy topic; tokens remain server-side after saving and are never returned by settings reads.
- Settings use atomic JSON replacement with mode 0600 in the existing data volume; tokens are plaintext at rest. Runtime incidents, cooldowns, and delivery status are intentionally memory-only. No history database was introduced.
- Browser verification found the shared Header clock initialized from `new Date()` during static rendering, causing hydration text mismatches. Start from a stable placeholder and populate on the client timer.

## Resource-efficiency assessment (2026-08-28)

- **Do not rewrite the backend from Go to Rust solely to reduce CPU/RAM yet.** The current backend is already a small, statically linked service. Most recurring work comes from collector behavior and OS/external calls rather than Gin or the Go runtime: every 1s it scans all host processes and reads CPU/RAM/disk/network/temperature data; every 5s it queries Docker, checks HTTP endpoints, and invokes `nsenter ... systemctl` even though systemd data is no longer displayed.
- **Optimize and measure the Go implementation first.** Highest-value candidates are: stop collecting unused systemd data; collect process, disk, and temperature data less frequently than lightweight CPU/RAM/network counters; reuse the Docker client and HTTP transport; make refresh intervals configurable; then measure container CPU and RSS before and after under the same workload.
- **Rust remains an option only if measured Go RSS is still unacceptable after those changes.** It may lower runtime memory and remove GC overhead, but it increases rewrite and maintenance cost (WebAuthn, JWT, WebSocket, Docker API, host-process safety, and Linux metric parity all need revalidation). For this low-concurrency monitor, the expected gain from changing language is smaller than the likely gain from reducing collection work.
- **If absolute minimum resources outweigh maintainability**, a Linux-only collector that reads `/proc` and `/sys` directly (implemented in either Go or Rust) would remove more overhead than a like-for-like language port using equivalent general-purpose libraries.

## Session 1 (2026-06-27)

- **Power/watts**: no standard sensor → replaced with usage % only
- **Multi-server**: single server only, by design
- **No database**: stateless backend, no historical persistence
- **Auth**: single passcode → JWT HS256, no user management
- **Backend lang**: Go (lightweight, single binary)
- **Docker socket**: mounted read-only `/var/run/docker.sock`
- **systemd access**: `pid: "host"` in docker compose (not privileged)

## Session 2 (2026-06-28)

- **WebSocket**: replaced 5s polling with WS push. Auth via `?token=` query param (WS Upgrade can't carry custom headers)
- **Background cache**: single goroutine collects every 3s; REST + WS read from cache. Eliminates per-request collection overhead. `cpu.Percent(0)` instead of `cpu.Percent(500ms)` — non-blocking
- **Systemd panel removed**: frontend dropped SystemdPanel, replaced with ProcessesPanel. Backend still collects systemd but it's unused in UI
- **Top processes**: backend sends 20, frontend sorts/slices to 12. Sortable by CPU/MEM/name/PID client-side
- **Host OS detection**: bind-mount `/etc/os-release:/host/os-release:ro` in `backend/docker-compose.yml`. Read at startup (not per-request)
- **Local IPs**: read from `/proc/1/net/fib_trie` (host network namespace via `pid: "host"`) — gets 192.168.x.x not Docker bridge 172.x
- **CPU temp**: tries `sensors` package first, falls back to `/sys/class/thermal/thermal_zone*/temp`. Shows nothing if unavailable
- **Sparkline animation**: slide-left on new data point via `g` transform + CSS cubic-bezier. `preserveAspectRatio="none"` + `width="100%"` for full-width
- **Two docker-compose.yml files**: `backend/docker-compose.yml` is production (server runs this). Root `docker-compose.yml` is dev. New volume mounts must go in BOTH
- **Alerting**: deferred at the time; implemented with ntfy in September 2026 (see above).
- **Historical data**: still no database, still stateless

## Session 3 (2026-07-01)

- **Health/Docker push frequency**: `servicesRefresh` in `backend/handlers/cache.go` changed from 30s → 5s. Drives both the services cache-refresh goroutine and the WS services ticker (`handlers/ws.go`) — one constant controls both, so this single change made Docker/Health update via socket much sooner
- **Removed frontend REST poll fallback**: `useMetrics.ts` had a 30s `setInterval(fetchServices, ...)` duplicating WS services push. Removed the interval — kept a single one-shot `fetchServices()` call on mount as a fill-in before the WS connection opens. Reason: redundant with WS now pushing every 5s; user chose "make WS push faster" over "keep both REST+WS" or "unify differently" when asked
- **System Health block**: added `SystemHealthPanel.tsx`, placed as its own row at the very bottom of the dashboard via a 5th grid row (`gridTemplateRows: "1fr 1fr 1fr 1fr auto"`) — auto-sizes without disturbing the existing 4 equal-height rows (user has a standing rule against changing desktop layout without asking)
  - v1: single blended % as one solid gauge bar
  - v2: pass/fail checklist with ✓/✕ icons + text labels per dimension — user rejected, said no text
  - v3: segmented bar of 10 small blocks, each = 10%, filled left-to-right based on score (avg of `100-cpu%`, `100-ram%`, `100-worst_disk%`, `docker running/total*100`, `health healthy/total*100`, skipping dimensions with no data). No text at all — pure visual, color red/yellow/green by score threshold (50/75). User's ask: "10 small segments, 10% each"
  - v4: added back a plain "System Health" title label above the bar (`text-xs text-zinc-500`, same style as other panel headers e.g. DiskPanel's "Disk") — user wanted the topic text but no per-segment/value labels
  - v5 (current): added score% next to the title, color-coded red/yellow/green to match the bar fill color

## Session 4 (2026-07-13)

- **Process kill feature**: added `POST /api/process/kill` (`{pid, force}`) — `force=false` sends SIGTERM, `force=true` sends SIGKILL, via gopsutil's `Process.Terminate()`/`Kill()`
- **Safety limits (backend, non-negotiable per user request)**: `collectors.KillProcess` refuses `pid < 300` (protects init/kernel workers/sshd/dockerd on the host) and refuses killing its own PID. No allowlist beyond that — any other PID from the top-20 list is killable with zero confirmation, per user's explicit choice ("kill it immediately, no confirm needed")
- **Why the PID floor matters here specifically**: backend container runs as root with `pid: "host"` + `cap_add: SYS_PTRACE` (see `backend/docker-compose.yml`) — gopsutil's kill syscalls hit the host PID namespace directly, not a sandboxed container namespace. Without this floor, "kill" from the UI could take down sshd/systemd/dockerd on the actual host
- **UI**: no confirm dialog (user's explicit choice). Two hover-reveal buttons per row in the existing `ProcessesPanel.tsx` — "term" (SIGTERM) and "kill" (force SIGKILL) — no new panel/block, so the 4-row desktop grid layout is untouched
- **Scope**: kill only works on PIDs already visible in the top-20 processes list (no manual PID input field) — user chose this over a free-text PID field
- **term/kill button UI iterated 3x**:
  - v1: plain text buttons ("term" / "kill")
  - v2: user asked for better UI → replaced with inline SVG icons (power icon for terminate, zap/bolt icon for force kill), hover-reveal on row (`opacity-0 group-hover:opacity-100`), spinner icon swaps in while `killing === pid`. Icons are local `PowerIcon`/`ZapIcon`/`SpinnerIcon` functions in `ProcessesPanel.tsx` — no icon library added (frontend has no lucide/heroicons dep)
  - v3: user asked for tooltips on the icons → custom `IconButton` wrapper component (not native `title=` — too slow/plain). Small dark badge (`bg-zinc-800`, `text-[10px]`) positioned `bottom-full` above the icon, fades+scales in via a `group/tip` hover scope (nested group, distinct from the row's own `group` used for hover-reveal)
- **Two rendering bugs found after v2/v3, both fixed**:
  1. Header row (`th`-equivalent) didn't have `gap-2` while data rows did → column alignment (CPU/Memory/PID) drifted right by the accumulated gap. Fixed by adding `gap-2` to the header flex row too, and reserving a matching `ACTIONS_WIDTH` (`w-[52px]`) spacer in the header for the actions column
  2. First row's tooltip was invisible — clipped by the rows container's `overflow-hidden`, since the tooltip renders _above_ the row (`bottom-full`) and the first row sits flush against the container's top edge. Fixed by changing the rows container from `overflow-hidden` to `overflow-visible` (safe since the list is already `.slice(0, 12)`-bounded, so nothing relies on the container clipping)
- **Unhandled promise rejection crashed the whole page**: `handleKill()` originally had no `.catch()`, only `.finally()`. When the backend's safety guard rejected a kill (400, e.g. protected low PID) or the process had already died, the thrown error went unhandled → Next.js dev overlay showed a full-screen "Runtime Error" instead of a small inline failure
  - Fixed in two places: `lib/auth.ts` `apiFetch` now reads the JSON body's `error` field on non-2xx responses instead of just throwing a bare `API error ${status}` (mirrors what `login()` already did)
  - `ProcessesPanel.tsx` `handleKill` now has a `.catch()` that stores `{pid, message}` in `killError` state, rendered as a small red inline label next to that row's process name — failures are scoped to the row, never crash the page

- **Header transparency**: dashboard header (`app/dashboard/page.tsx`) needed a translucent look.
  - v1: `bg-zinc-950/80 backdrop-blur-sm` — looked opaque, alpha over near-identical `bg-zinc-950` page bg gave no contrast
  - v2: `bg-white/5 backdrop-blur-sm` — still not visibly translucent because the header sat in normal flex flow (`shrink-0` in a `flex flex-col` column) with nothing behind it to blur; the content area started below it, not underneath it
  - v3 (historical): header is now `absolute top-0 inset-x-0 z-10` so it floats **over** the dashboard content instead of pushing it down. Outer wrapper changed from `flex flex-col` to `relative`. Content scroll container got `pt-12` (matches header's `h-12`) so cards aren't hidden under it, and its grid height became `sm:h-[calc(100%-3rem)]` instead of `sm:h-full`. Now `bg-white/5 backdrop-blur-md` actually blurs the Row-1 cards as they scroll underneath — NOT YET visually verified in browser (would need PASSCODE/JWT_SECRET env + running the stack); user was asked and declined verification for now

## Session 5 (2026-07-24)

- **Ping sparkline gained y-axis tick labels** (`PingPanel.tsx`). Scale rule: `yMax = max(100, ceil(dataMax/100)*100)`, labels every 100ms from 0 to yMax, rendered top-to-bottom (descending). Example: current ping 93ms → labels "100ms, 0ms" (2 ticks); 143ms → "200ms, 100ms, 0ms" (3 ticks). Label count always brackets the live max latency up to the next 100ms boundary.
- **Label placement iterated 2x** — user caught both issues by eye, not by describing them upfront:
  1. v1 put labels left of the graph — user said axis labels go on the **right** side of a line graph, and wanted visible gap between the graph and the labels (not flush). Fixed: swapped DOM order (`Sparkline` first, label column second) inside a `flex gap-3` row.
  2. v1 also shrank the sparkline itself to make room for labels — user rejected this ("the line graph must look the same as before" / graph must stay full size), wanted the whole Ping block to **expand** instead. Fixed: bumped `Sparkline` from 120×24 to 140×40, and changed Row 3's grid proportion in `app/dashboard/page.tsx` from `gridTemplateRows: "1fr 1fr 1fr 1fr auto"` to `"1fr 1fr 1.4fr 1fr auto"` — only the ping/health row grew, others untouched. Label column also got more vertical breathing room (`py-0.5` → `py-1`).
  - **Takeaway**: when adding a y-axis/legend to an existing sparkline-style panel, default to (a) labels on the right with a real gap, (b) never shrink the existing line to fit new UI — grow the container instead, even if that means touching the desktop grid's row-height ratios (touching ratios ≠ touching the grid structure, which is what the "don't change desktop layout without asking" rule is protecting).
- **`Sparkline.tsx` gained an optional `maxOverride` prop** — `buildPath` normally scales y-axis to `Math.max(...data, 1)` (tightest fit to its own data), but ping needed a fixed round-number scale so the line lines up with round-number tick labels. Additive only — Cpu/Ram/Net panels don't pass it, so their auto-fit behavior is unchanged.

## Session 6 (2026-07-28)

- **Context**: commit `a9b0476 add passkey` landed WebAuthn passkey login/registration (backend `handlers/passkey.go` + `store/passkey.go`, frontend `lib/auth.ts` + `login/page.tsx` + `settings/page.tsx`) without a prior planning session — this session picks up from there.
- **User's ask (grilled, multi-select)**: (1) review + test what exists, (2) add passkey management features (list/delete registered passkeys), (3) set real production RPID/origin config (currently defaults to `localhost`/`http://localhost:3000`), (4) write a README for passkey usage.
- **Session-log format decision**: user chose to keep using the existing `decisions.md`/`feedback.md`/`structure.md` files (append per-session sections) rather than a new dedicated `sessions.md` file — matches the pattern `.claude/CLAUDE.md` already documents. User's instruction is standing/mandatory: save a session entry here _before_ starting work (or right after grilling), then reconcile/tidy it after finishing — every single session, not just this one.
- **Initial review findings (backend passkey code), to act on this session**:
  1. `sessionStore` (in-memory map of in-flight WebAuthn ceremonies in `handlers/passkey.go`) has no expiry/cleanup — abandoned registration/login ceremonies accumulate forever. `webauthn.Config.Timeouts.Registration.Enforce` is never set, so the library doesn't enforce session expiry either.
  2. `PasskeyStore.Credentials()`/schema has no per-credential nickname or created-at timestamp — needed before a "list/delete passkeys" UI can show anything meaningful in Settings.
  3. `.env.example` (root and `backend/`) don't document `PASSKEY_RPID`/`PASSKEY_ORIGIN` at all — anyone following the example env will silently stay on `localhost` defaults.
  4. `PASSKEY_RPID`/`PASSKEY_ORIGIN` still default to `localhost`/`http://localhost:3000` in both compose files — needs the real prod domain from user before going live.
  5. (Pre-existing, unrelated to passkey but adjacent) `main.go` hardcodes `corsConfig.AllowAllOrigins = true` — the `FRONTEND_ORIGIN` env var is read into compose but never actually consulted by the CORS setup. Flagged for awareness, not necessarily in scope to fix this session.
- **Production domains (user-provided)**: frontend = `server.b-bsw.com`, backend = `api-monitor.b-bsw.com`. Since `navigator.credentials.create/get` runs in the browser on the **frontend** origin, `PASSKEY_RPID` must be (or be a registrable-domain suffix of) the frontend host → `PASSKEY_RPID=server.b-bsw.com`, `PASSKEY_ORIGIN=https://server.b-bsw.com`. The backend domain (`api-monitor.b-bsw.com`) is irrelevant to WebAuthn RP config — it's just where the API lives; CORS/API calls go cross-origin backend↔frontend already via existing rewrites/CORS, unaffected by RPID.
- **Passkey nickname UX decided**: user types their own label before/at registration (not auto-generated) — needed so Settings can list + delete individual passkeys meaningfully.
- **Local dev `.env`/`backend/.env` values stay on `localhost`** — the prod domains are for the actual deployed server's env, not this local dev checkout, since WebAuthn origin must match wherever the browser actually navigates (localhost:3000 for local dev). Prod values get documented in the new passkey README instead of overwriting local dev env.

### What was actually built (session 6 close-out)

- **`backend/store/passkey.go` rewritten**: added `StoredCredential{Credential webauthn.Credential, Name string, CreatedAt time.Time}` — `Credential` is a **named field, not embedded**, specifically because `webauthn.Credential` has a custom pointer-receiver `UnmarshalJSON` that would otherwise get promoted and swallow the whole JSON object, silently dropping `Name`/`CreatedAt` on unmarshal. Verified by reading the vendored library source directly rather than assuming.
- **Backward-compatible migration**: `load()` now probes each raw JSON array element for a `"credential"` wrapper key to tell old flat `webauthn.Credential` entries from new wrapped ones. Old entries migrate in-memory to `StoredCredential{Name: "Passkey (unnamed)", CreatedAt: now}` and the file is rewritten (self-healing) the first time it's loaded, with a `log.Printf` noting how many were migrated. This matters because the production server already had passkeys registered under the old schema before this session — this session's local checkout has no `data/` dir at all, so this path is untested against real prod data, only against a hand-written fixture in `passkey_test.go`.
- **`DeleteCredential(id []byte) error`** added, returns sentinel `ErrCredentialNotFound`. `AddCredential` now requires a non-empty `name` (returns an error otherwise) — enforces the user-typed-nickname decision at the store layer, not just the UI.
- **Session TTL hardening in `backend/handlers/passkey.go`**: `sessionStore` changed from a bare `map[string]webauthn.SessionData` to `map[string]sessionEntry{data, createdAt}`, swept by a `cleanupSessionsLoop()` goroutine (1-min ticker, 5-min TTL) started from `InitPasskey()`. Layered on top of (not instead of) the library's own `Timeouts.{Login,Registration}.Enforce = true`, which rejects stale ceremonies at finish-time — the goroutine sweep only backstops ceremonies that never call finish at all.
- **New endpoints**: `GET /api/passkey/list` (metadata only — id/name/createdAt, never public key material) and `DELETE /api/passkey/:id` (base64url-encoded credential ID in the path, 404 via `ErrCredentialNotFound`, 400 on bad base64). `PasskeyRegisterFinish` now requires `?name=` (threaded via query param, same pattern as the existing `?sessionId=`, since the request body must stay the library's exact expected shape).
- **Frontend**: `frontend/app/settings/page.tsx` rewritten with a nickname input + "Add passkey" button, a list of registered passkeys (name + formatted date), and a two-tap inline delete confirm per row (trash icon → Confirm/Cancel, `.catch()`-scoped error text per row) — see [[feedback]] session 6 entries for why two-tap rather than native `confirm()` or process-kill's zero-confirm pattern. `frontend/lib/auth.ts` gained `listPasskeys()`, `deletePasskey(id)`, and `registerPasskey(name)` (now requires/validates a name instead of taking no args). `frontend/types/index.ts` gained `PasskeyInfo{id, name, createdAt}`.
- **Production RPID/origin documented, not applied to local env**: `PASSKEY_RPID=server.b-bsw.com`, `PASSKEY_ORIGIN=https://server.b-bsw.com` written into a new `backend/docs/passkey.md` README and as commented-out examples in both `.env.example` files, plus a one-line comment pointing to the doc in both `docker-compose.yml` files. No active default values changed in either compose file or any local `.env` — those still default to `localhost`/`http://localhost:3000`, applying prod values is a deploy-time env-var operation on the actual server, out of scope for this repo checkout.
- **Test coverage added**: `backend/store/passkey_test.go` — first `_test.go` file in this repo. Covers add/round-trip, name-required validation, delete-not-found, delete-removes-only-match, update-preserves-metadata, and the old-format migration + self-heal rewrite. **Not yet executed successfully in this session** — every `go test` attempt hit a transient "claude-sonnet-5 is temporarily unavailable, auto mode cannot determine Bash safety" tool-classifier outage that also blocked ScheduleWakeup and the Agent tool, not just this one command. Code was reviewed manually (line-by-line against the store implementation) and appears correct, but is NOT run-verified — this is a known gap, not a silent claim of "tests pass." Re-run `go test ./store/... -v` from `backend/` as the first thing next session if not already done.
- **Deferred, flagged not fixed**: `main.go`'s `corsConfig.AllowAllOrigins = true` (pre-existing, unrelated to passkey — WebAuthn's own `RPOrigins` binding is the actual protection for the ceremony regardless of CORS policy). Documented as a known gap in `backend/docs/passkey.md`'s limitations section rather than fixed, since it was out of the user's four-part ask.
- **Not done this session**: manual browser end-to-end verification (register with nickname → list → delete → passwordless login) — requires a running dev stack, which wasn't started. `go build ./...`/`go vet ./...` were run clean earlier in the session (before the test file existed); need re-running now that `passkey_test.go` exists, once the Bash tool outage clears.

## Session 7 (2026-08-14)

- **Theme changed to pure black (`ดำสนิท`)**: `--background` in `frontend/app/globals.css` changed from `#09090b` (zinc-950) to `#000000`, plus the three page-root wrappers that hardcoded `bg-zinc-950` directly (`app/dashboard/page.tsx`, `app/login/page.tsx`, `app/settings/page.tsx`) switched to `bg-black`. Card/panel surfaces (`bg-zinc-900/60`, `bg-white/5` etc.) were left untouched — only the page background is pure black, panels keep their existing translucent-zinc contrast against it. `bg-zinc-950` still appears twice as button text color (white button, dark text) in login/settings — not a background, left as-is.
- **Not verified in browser**: dev server wasn't running and wasn't started for this change since it's a single-property color swap with no layout/logic risk — flag if the user wants a visual check.
- **Card/panel surfaces unified to `bg-white/5`**: user asked to make "block components" (cards/panels) match the new pure-black theme better. Changed `Card` in `app/dashboard/page.tsx` and the passkey card in `app/settings/page.tsx` from `bg-zinc-900/60` → `bg-white/5` (removes the zinc tint, reads as a neutral translucent layer over pure black, matches the style already used by inputs/buttons like `bg-white/5 border-white/10`). Also changed the process-name tooltip in `ProcessesPanel.tsx` from `bg-zinc-800` → `bg-white/10` (needed more opacity than /5 since it's a small floating tooltip that must stay legible over any panel content behind it). Left `bg-zinc-600`/`bg-zinc-700` alone in `DockerPanel.tsx`/`SystemdPanel.tsx` — those are stopped/idle status-dot colors, not surface backgrounds, unrelated to the theme sweep.
- **Takeaway**: this project's "surface" convention for anything sitting on the black page background is now consistently `bg-white/{3,10}` + `border-white/{6,10}`, not `bg-zinc-900`/`bg-zinc-800`. Default to `bg-white/3` for new card-like surfaces going forward.
- **Card opacity darkened `/5` → `/3`**: user said the `bg-white/5` cards looked too bright against pure black; darkened both `Card` (`app/dashboard/page.tsx`) and the passkey card (`app/settings/page.tsx`) to `bg-white/3`. Tooltip (`ProcessesPanel.tsx`, `bg-white/10`) left alone — it's a floating element that needs to read clearly over arbitrary content, not a resting surface, so it doesn't follow the same darkening.
- **Hidden scrollbars added**: new `.scrollbar-hide` utility class in `globals.css` (`scrollbar-width: none` + `-ms-overflow-style: none` + `::-webkit-scrollbar { display: none }`) — scroll still works, just no visible scrollbar track/thumb. Applied to the three `overflow-y-auto` containers that actually scroll: the dashboard page's main scroll area, the settings page's main scroll area, and `SystemdPanel`'s internal unit list. Purely visual, chosen via a Tailwind-only custom utility (no plugin) to match the "Tailwind exclusively" convention while still needing raw CSS since Tailwind v4 core has no built-in scrollbar-hide utility.

## Session 8 (2026-08-24)

- **PWA service worker broke page loads after every deploy** (user report: frontend wouldn't load until browser cache cleared; installed PWA same). Root cause in the session-7-era `frontend/public/sw.js`: cache-first for ALL same-origin GETs including document navigations. After each deploy the SW served stale cached HTML pointing at old `/​_next/static/chunks/*-<hash>.js` filenames that the new build had replaced → chunk requests 404 → blank page. Clearing the cache fetched fresh HTML with matching hashes, which is why it "fixed" it.
- **Rewrote `sw.js` fetch strategies** (CACHE_NAME bumped `monitor-shell-v1` → `v2`, so activation deletes every broken v1 cache on existing installs):
  - Navigations (`request.mode === "navigate"`): **network-first**, cache updated on success, cached copy only as offline fallback (`/dashboard` as last resort). Deploys now take effect immediately.
  - `/_next/static/`: cache-first — safe because Next.js asset URLs are content-hashed (new build = new URLs, never stale).
  - Everything else (icons, manifest…): stale-while-revalidate.
  - Never-cached list unchanged (`/api/`, `/auth/`, `/passkey/`, `/ping`, `/ws`) plus new skip for Next.js RSC payload fetches (`RSC` header / `_rsc` query param) so router prefetch data can't go stale.
  - Added `skipWaiting()` (install) + `clients.claim()` (activate) so new workers take over immediately instead of waiting for all tabs to close.
- **Precache changed from `/` to `/dashboard`**: `app/page.tsx` server-side redirects `/` → `/dashboard`, so precaching `/` meant caching a redirect response — avoided by precaching the real 200 document.
- **`RegisterSW.tsx` auto-reload**: listens for `controllerchange` and reloads once when an *updated* worker takes control (guarded: only registered if `navigator.serviceWorker.controller` already exists, so first-ever install doesn't cause a pointless reload). This lets already-broken installs self-heal — broken page loads, v2 worker activates mid-load, reload gets fresh HTML — without the user manually clearing cache.
- Verified only statically: `node --check sw.js` + `bunx tsc --noEmit` clean. No live deploy/browser test of the update flow (needs a real redeploy + existing install to observe).
- **App icon replaced** with a user-supplied image (Pinterest URL): black square with white half-disc + full disc. All PNGs regenerated from the source via macOS `sips` (`icon-192/512`, `icon-maskable-512`, `apple-touch-icon` 180, `favicon-32`); filenames unchanged so `manifest.json`/`layout.tsx` needed no edits. The maskable PNG is a straight resize — verified the artwork sits inside the maskable safe zone (farthest shape point ≈244px from center vs 294px safe radius at source scale). `icon.svg`/`icon-maskable.svg` (unreferenced anywhere in code — only the PNGs are used by manifest/layout) redrawn as clean vector recreations of the new mark instead of base64-embedding the JPEG. `CACHE_NAME` bumped v2→v3 so installed PWAs re-precache the new icons on next launch (precache assets only re-fetch on a new SW install).

## Session 9 (2026-08-28)

- Audited `.claude` against the current repository. Corrected stale WebSocket documentation from 3s/30s to the implemented 1s/5s intervals and refreshed current-state metadata.
- Changed the memory policy from logging every edit to recording only durable project context. Current code/configuration remains the source of truth, secrets must never enter memory, and temporary tool failures should not become persistent project facts.
- Simplified local command permissions: added routine backend/frontend verification commands and removed obsolete, malformed, machine-specific, or one-time entries.
- Resolved the session-6 test gap: `go test ./...` passed on 2026-08-28, including `monitor-server/store`.

## Beszel migration (2026-12-30)

The Beszel-only architecture supersedes earlier decisions about Local, Proxmox and Monitor agents. Use one snapshot poll per six seconds and one cached update per second. Keep identity stable through renames. Separate absent telemetry from explicit failure. Reassign Tuya explicitly. Keep privileged host mounts and Docker sockets out of both stacks.
