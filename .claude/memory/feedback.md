---
name: user-feedback
description: Preferences and corrections from the user across all sessions
metadata:
  type: feedback
---

# User Feedback

## Use bun instead of npm/npx
Always use `bun` / `bunx` for frontend package management and scripts.

**Why:** user rejected npx in session 1, said "use bun"
**How to apply:** `bun add`, `bun run`, `bunx` — never `npm` or `npx`

## Tailwind-only styling
Frontend uses Tailwind CSS exclusively — no CSS-in-JS, no extra stylesheets beyond globals.css.

**Why:** user confirmed "frontend ใช้ tailwind"
**How to apply:** all styling via Tailwind utility classes only

## No gradient/glow on graphs
User explicitly rejected gradient fill under sparklines ("ไม่เอาแสงเงา").

**Why:** user said so after gradient was added in session 2
**How to apply:** Sparkline = line only, no area fill, no shadow

## Edit backend/docker-compose.yml not root
Production server runs `backend/docker-compose.yml`. Root `docker-compose.yml` is dev only.

**Why:** container name was `backend-backend-1` not `monitor-server-backend-1` — reveals server runs from backend/ dir
**How to apply:** when adding volumes/env/config to backend service, always edit `backend/docker-compose.yml`. Also update root compose for dev parity.

## Desktop layout: fixed 4-row grid filling viewport
User asked to restore `h-screen` + `gridTemplateRows: "1fr 1fr 1fr 1fr"` after responsive refactor changed it.

**Why:** user said "desktop ขอ layout เดิม"
**How to apply:** keep `h-screen overflow-hidden` on outer wrapper, `sm:grid sm:h-full` with fixed row template for desktop. Mobile stacks with `flex flex-col`.

## Table-like panels: header row must mirror data row's flex spacing exactly
In `ProcessesPanel.tsx`, the header row was missing `gap-2` that the data rows had, so columns silently drifted misaligned once an actions column was added.

**Why:** user caught it visually ("th มันไม่ตรงกับ td") — not something type-checking or a build would catch
**How to apply:** whenever a header/label row and its data rows are separate flex containers (not a real `<table>`), any spacing/width class added to one must be added to the other too, including spacer `div`s for columns like hover-reveal actions that have no header label.

## Prefer custom tooltips over native `title=`, but check they don't get clipped
User asked for "icon มี tooltip ด้วย" — implemented as a custom absolutely-positioned tooltip (`group/tip` pattern) rather than the native `title` attribute, since native tooltips are slow to appear and plain-styled.

**Why:** matches this project's general preference for polished custom UI over browser defaults; native `title` was the first (rejected implicitly) attempt
**How to apply:** when adding an absolutely-positioned tooltip that renders outward from its container edge (e.g. `bottom-full`), check the parent scroll/list container doesn't have `overflow-hidden` clipping it — this bit us on the very first row since it sits flush against the container's top edge with no other row above to give it breathing room. See [[session-decisions]] session 4.

## Graph axis labels go on the right, and adding them must never shrink the existing line graph
When adding y-axis tick labels to a sparkline (`PingPanel.tsx`, session 5), first attempt put labels on the left and shrank the graph to fit. User rejected both: labels belong on the **right** with a visible gap, and the line graph itself must stay the same size (or bigger) — grow the surrounding container/card instead of compressing the graph.

**Why:** user said "กราฟเส้นเส้นเหมือนเดิม" (the line graph must look the same as before) and "แกน y ต้องอยู่ขวาสุด แล้วต้องห่างกันด้วย" (y-axis must be on the far right, with real spacing) — meaning the first pass didn't get this right upfront
**How to apply:** for any future sparkline/chart that gains axis labels or a legend, default to: labels/legend on the right, real gap (not flush) between graph and labels, and if space is tight, expand the panel/card/grid-row instead of shrinking the graph — even if that means adjusting desktop grid row-height ratios (e.g. `1fr` → `1.4fr`). See [[session-decisions]] session 5.

## Always `.catch()` promises tied to user-triggered mutations (kill, delete, etc.), never rely on `.finally()` alone
`handleKill()` in `ProcessesPanel.tsx` had only `.finally()`, so a rejected fetch (backend 400 from the PID safety guard) became an unhandled promise rejection and Next.js's dev overlay showed a full-page "Runtime Error" for what should've been a small inline failure.

**Why:** user reported the crash as a runtime error report, not a stated preference — but it revealed a real gap: destructive/mutating actions in this codebase need local error handling, not just loading-state cleanup
**How to apply:** for any action button that calls a mutating API (kill process, future delete/restart actions), always add `.catch(e => setSomeLocalErrorState(...))` and render the error scoped to that row/item — never let it bubble up uncaught. Also make `apiFetch` surface the backend's actual `{error: "..."}` message instead of a generic `API error ${status}`.
