---
name: user-feedback
description: Preferences and corrections from the user across all sessions
metadata:
  type: feedback
---

# User Feedback

## Standalone dashboard
Preserve the original single-machine dashboard for standalone Linux installations. Beszel is optional. Hide multi-machine navigation when it is disabled. Match the standalone card styling and row order across Linux, Host, VM and LXC dashboards. Keep All machines available after a primary machine is selected.

## All machines
Use the Beszel All Systems reference for the fleet overview. Show one clickable card per machine with a status dot, aligned CPU, memory and disk bars, and available snapshot readings. Use three columns on wide screens and fewer on smaller screens.

## Use bun instead of npm/npx
Always use `bun` / `bunx` for frontend package management and scripts.

**Why:** user rejected npx in session 1, said "use bun"
**How to apply:** `bun add`, `bun run`, `bunx` — never `npm` or `npx`

## Tailwind-only styling
Frontend uses Tailwind CSS exclusively — no CSS-in-JS, no extra stylesheets beyond globals.css.

**Why:** user confirmed "frontend uses tailwind"
**How to apply:** all styling via Tailwind utility classes only

## No gradient/glow on graphs
User explicitly rejected gradient fill under sparklines ("no shadow/glow effects").

**Why:** user said so after gradient was added in session 2
**How to apply:** Sparkline = line only, no area fill, no shadow

## Production Compose at the repository root
Keep `docker compose up -d` at the root on the latest release for both frontend and backend. Use `docker-compose.dev.yml` for local builds. Preserve the legacy entry point in `backend/` for existing installations.

## Prioritize the main machine

The primary user is a homelab owner managing Proxmox and Linux. Prioritize checking the main machine in real time on entry, with direct switching to another machine as needed. See [Product](../../PRODUCT.md) for the confirmed workflows.

## Keep the original dashboard and header across views

Use [Server Monitor](../../DESIGN.md) as the visual reference. Keep the interface calm and easy to scan, separate resting cards with borders and reserve visible elevation for floating controls. Use descriptive color names such as Pure Black and Soft White in documentation.

The user wants one consistent interface for Proxmox and independent Linux. Align live cards by row. Cards in the same row match the tallest card in that row. Each row sizes independently. Keep ping and process panels wide and System Health at the bottom. Stack panels on mobile. Keep the existing 48px header in normal flow above the scroll area so content never starts behind it.

Keep the original rounded 2px card border at 8% white on black. Give cards 16px gaps and tabs 8px gaps. Avoid outlines around every navigation tab. Use `MonitorShell` for signed-in views. Keep the machine picker and navigation in the same position, show the current view and use shared Tailwind card, tab, field and button styles. Keep fleet management read-only. Add machines through Proxmox or configuration, without an Add Machine screen.

## Table-like panels: header row must mirror data row's flex spacing exactly
In `ProcessesPanel.tsx`, the header row was missing `gap-2` that the data rows had, so columns silently drifted misaligned once an actions column was added.

**Why:** user caught it visually ("the header row doesn't line up with the data row") — not something type-checking or a build would catch
**How to apply:** whenever a header/label row and its data rows are separate flex containers (not a real `<table>`), any spacing/width class added to one must be added to the other too, including spacer `div`s for columns like hover-reveal actions that have no header label.

## Prefer custom tooltips over native `title=`, but check they don't get clipped
User asked for "the icon to also have a tooltip" — implemented as a custom absolutely-positioned tooltip (`group/tip` pattern) rather than the native `title` attribute, since native tooltips are slow to appear and plain-styled.

**Why:** matches this project's general preference for polished custom UI over browser defaults; native `title` was the first (rejected implicitly) attempt
**How to apply:** when adding an absolutely-positioned tooltip that renders outward from its container edge (e.g. `bottom-full`), check the parent scroll/list container doesn't have `overflow-hidden` clipping it — this bit us on the very first row since it sits flush against the container's top edge with no other row above to give it breathing room. See [[session-decisions]] session 4.

## Graph axis labels go on the right, and adding them must never shrink the existing line graph
When adding y-axis tick labels to a sparkline (`PingPanel.tsx`, session 5), first attempt put labels on the left and shrank the graph to fit. User rejected both: labels belong on the **right** with a visible gap, and the line graph itself must stay the same size (or bigger) — grow the surrounding container/card instead of compressing the graph.

**Why:** user said "the line graph must look the same as before" and "the y-axis must be on the far right, with real spacing" — meaning the first pass didn't get this right upfront
**How to apply:** for any future sparkline/chart that gains axis labels or a legend, default to: labels/legend on the right, real gap (not flush) between graph and labels, and if space is tight, expand the panel/card/grid-row instead of shrinking the graph — even if that means adjusting desktop grid row-height ratios (e.g. `1fr` → `1.4fr`). See [[session-decisions]] session 5.

## Handle failed mutations locally

Catch rejected promises from actions such as deleting a passkey. Show the API error beside the relevant control instead of leaving an unhandled rejection.

## Named entities (passkeys, and likely future list items) should be user-typed, never auto-generated
When asked whether new passkeys should get an auto-generated label or a user-typed nickname, user chose user-typed explicitly ("let the user type their own name").

**Why:** user picked this over the "Recommended" auto-generated option offered — a list of items (passkeys, and probably any future named-item list) is only useful if the names are meaningful to the user, not device-fingerprint-derived boilerplate
**How to apply:** for any future feature that lets the user register/create multiple named items they'll need to tell apart later, default to a required user-typed name field, not an auto-generated placeholder. See [[session-decisions]] session 6.

## Pure black theme with original dashboard card borders
User asked for pure black (`ดำสนิท`) background, then asked to make all "block" components (cards/panels) match the black theme consistently, then asked for the cards even darker.

**Why:** user explicitly requested the black background, then unifying block/card colors to match it, then darkening further because `/5` still looked too bright — iterative refinement in session 7
**How to apply:** page background is `bg-black` / `--background: #000000`. Any card-like resting surface sitting on it uses the shadcn `Card` with `bg-card border-2 border-border` (black with 8% white border) — not `bg-zinc-900`/`bg-zinc-800`, not `/5` (too bright per user). Floating/transient elements like tooltips can stay brighter (e.g. `bg-white/10`) since they need to read over arbitrary content, not blend with the page. Status-indicator dots (running/stopped colors like `bg-zinc-600`/`bg-zinc-700`) are a separate concern, don't get swept into surface-color changes.

## Delete confirmation

Keep passkey deletion as a two-step inline Confirm/Cancel action with errors scoped to the selected credential.
