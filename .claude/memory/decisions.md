---
name: session-decisions
description: Design decisions and tradeoffs across all sessions
metadata:
  type: project
---

# Design Decisions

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
- **Alerting**: still deferred
- **Historical data**: still no database, still stateless

## Session 3 (2026-07-01)
- **Health/Docker push frequency**: `servicesRefresh` in `backend/handlers/cache.go` changed from 30s → 5s. Drives both the services cache-refresh goroutine and the WS services ticker (`handlers/ws.go`) — one constant controls both, so this single change made Docker/Health update via socket much sooner
- **Removed frontend REST poll fallback**: `useMetrics.ts` had a 30s `setInterval(fetchServices, ...)` duplicating WS services push. Removed the interval — kept a single one-shot `fetchServices()` call on mount as a fill-in before the WS connection opens. Reason: redundant with WS now pushing every 5s; user chose "make WS push faster" over "keep both REST+WS" or "unify differently" when asked
- **System Health block**: added `SystemHealthPanel.tsx`, placed as its own row at the very bottom of the dashboard via a 5th grid row (`gridTemplateRows: "1fr 1fr 1fr 1fr auto"`) — auto-sizes without disturbing the existing 4 equal-height rows (user has a standing rule against changing desktop layout without asking)
  - v1: single blended % as one solid gauge bar
  - v2: pass/fail checklist with ✓/✕ icons + text labels per dimension — user rejected, said no text
  - v3: segmented bar of 10 small blocks, each = 10%, filled left-to-right based on score (avg of `100-cpu%`, `100-ram%`, `100-worst_disk%`, `docker running/total*100`, `health healthy/total*100`, skipping dimensions with no data). No text at all — pure visual, color red/yellow/green by score threshold (50/75). User's ask: "หลอดเล็กๆ 10 หลอด ทีละ 10%"
  - v4: added back a plain "System Health" title label above the bar (`text-xs text-zinc-500`, same style as other panel headers e.g. DiskPanel's "Disk") — user wanted the topic text but no per-segment/value labels
  - v5 (current): added score% next to the title, color-coded red/yellow/green to match the bar fill color

## Session 4 (2026-07-13)
- **Process kill feature**: added `POST /api/process/kill` (`{pid, force}`) — `force=false` sends SIGTERM, `force=true` sends SIGKILL, via gopsutil's `Process.Terminate()`/`Kill()`
- **Safety limits (backend, non-negotiable per user request)**: `collectors.KillProcess` refuses `pid < 300` (protects init/kernel workers/sshd/dockerd on the host) and refuses killing its own PID. No allowlist beyond that — any other PID from the top-20 list is killable with zero confirmation, per user's explicit choice ("kill ทันทีไม่ต้อง confirm")
- **Why the PID floor matters here specifically**: backend container runs as root with `pid: "host"` + `cap_add: SYS_PTRACE` (see `backend/docker-compose.yml`) — gopsutil's kill syscalls hit the host PID namespace directly, not a sandboxed container namespace. Without this floor, "kill" from the UI could take down sshd/systemd/dockerd on the actual host
- **UI**: no confirm dialog (user's explicit choice). Two hover-reveal buttons per row in the existing `ProcessesPanel.tsx` — "term" (SIGTERM) and "kill" (force SIGKILL) — no new panel/block, so the 4-row desktop grid layout is untouched
- **Scope**: kill only works on PIDs already visible in the top-20 processes list (no manual PID input field) — user chose this over a free-text PID field
- **term/kill button UI iterated 3x**:
  - v1: plain text buttons ("term" / "kill")
  - v2: user asked for better UI → replaced with inline SVG icons (power icon for terminate, zap/bolt icon for force kill), hover-reveal on row (`opacity-0 group-hover:opacity-100`), spinner icon swaps in while `killing === pid`. Icons are local `PowerIcon`/`ZapIcon`/`SpinnerIcon` functions in `ProcessesPanel.tsx` — no icon library added (frontend has no lucide/heroicons dep)
  - v3: user asked for tooltips on the icons → custom `IconButton` wrapper component (not native `title=` — too slow/plain). Small dark badge (`bg-zinc-800`, `text-[10px]`) positioned `bottom-full` above the icon, fades+scales in via a `group/tip` hover scope (nested group, distinct from the row's own `group` used for hover-reveal)
- **Two rendering bugs found after v2/v3, both fixed**:
  1. Header row (`th`-equivalent) didn't have `gap-2` while data rows did → column alignment (CPU/Memory/PID) drifted right by the accumulated gap. Fixed by adding `gap-2` to the header flex row too, and reserving a matching `ACTIONS_WIDTH` (`w-[52px]`) spacer in the header for the actions column
  2. First row's tooltip was invisible — clipped by the rows container's `overflow-hidden`, since the tooltip renders *above* the row (`bottom-full`) and the first row sits flush against the container's top edge. Fixed by changing the rows container from `overflow-hidden` to `overflow-visible` (safe since the list is already `.slice(0, 12)`-bounded, so nothing relies on the container clipping)
- **Unhandled promise rejection crashed the whole page**: `handleKill()` originally had no `.catch()`, only `.finally()`. When the backend's safety guard rejected a kill (400, e.g. protected low PID) or the process had already died, the thrown error went unhandled → Next.js dev overlay showed a full-screen "Runtime Error" instead of a small inline failure
  - Fixed in two places: `lib/auth.ts` `apiFetch` now reads the JSON body's `error` field on non-2xx responses instead of just throwing a bare `API error ${status}` (mirrors what `login()` already did)
  - `ProcessesPanel.tsx` `handleKill` now has a `.catch()` that stores `{pid, message}` in `killError` state, rendered as a small red inline label next to that row's process name — failures are scoped to the row, never crash the page

- **Header transparency**: dashboard header (`app/dashboard/page.tsx`) needed a translucent look.
  - v1: `bg-zinc-950/80 backdrop-blur-sm` — looked opaque, alpha over near-identical `bg-zinc-950` page bg gave no contrast
  - v2: `bg-white/5 backdrop-blur-sm` — still not visibly translucent because the header sat in normal flex flow (`shrink-0` in a `flex flex-col` column) with nothing behind it to blur; the content area started below it, not underneath it
  - v3 (current): header is now `absolute top-0 inset-x-0 z-10` so it floats **over** the dashboard content instead of pushing it down. Outer wrapper changed from `flex flex-col` to `relative`. Content scroll container got `pt-12` (matches header's `h-12`) so cards aren't hidden under it, and its grid height became `sm:h-[calc(100%-3rem)]` instead of `sm:h-full`. Now `bg-white/5 backdrop-blur-md` actually blurs the Row-1 cards as they scroll underneath — NOT YET visually verified in browser (would need PASSCODE/JWT_SECRET env + running the stack); user was asked and declined verification for now

## Session 5 (2026-07-24)
- **Ping sparkline gained y-axis tick labels** (`PingPanel.tsx`). Scale rule: `yMax = max(100, ceil(dataMax/100)*100)`, labels every 100ms from 0 to yMax, rendered top-to-bottom (descending). Example: current ping 93ms → labels "100ms, 0ms" (2 ticks); 143ms → "200ms, 100ms, 0ms" (3 ticks). Label count always brackets the live max latency up to the next 100ms boundary.
- **Label placement iterated 2x** — user caught both issues by eye, not by describing them upfront:
  1. v1 put labels left of the graph — user said axis labels go on the **right** side of a line graph, and wanted visible gap between the graph and the labels (not flush). Fixed: swapped DOM order (`Sparkline` first, label column second) inside a `flex gap-3` row.
  2. v1 also shrank the sparkline itself to make room for labels — user rejected this ("กราฟเส้นเส้นเหมือนเดิม" / graph must stay full size), wanted the whole Ping block to **expand** instead. Fixed: bumped `Sparkline` from 120×24 to 140×40, and changed Row 3's grid proportion in `app/dashboard/page.tsx` from `gridTemplateRows: "1fr 1fr 1fr 1fr auto"` to `"1fr 1fr 1.4fr 1fr auto"` — only the ping/health row grew, others untouched. Label column also got more vertical breathing room (`py-0.5` → `py-1`).
  - **Takeaway**: when adding a y-axis/legend to an existing sparkline-style panel, default to (a) labels on the right with a real gap, (b) never shrink the existing line to fit new UI — grow the container instead, even if that means touching the desktop grid's row-height ratios (touching ratios ≠ touching the grid structure, which is what the "don't change desktop layout without asking" rule is protecting).
- **`Sparkline.tsx` gained an optional `maxOverride` prop** — `buildPath` normally scales y-axis to `Math.max(...data, 1)` (tightest fit to its own data), but ping needed a fixed round-number scale so the line lines up with round-number tick labels. Additive only — Cpu/Ram/Net panels don't pass it, so their auto-fit behavior is unchanged.
