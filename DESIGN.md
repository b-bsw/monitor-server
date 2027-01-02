---
name: Server Monitor
description: A quiet black dashboard with bright readings, thin graph lines and outlined panels.
colors:
  background: "#000000"
  foreground: "#fafafa"
  card: "#0c0d10"
  white: "#ffffff"
  popover: "#18181b"
  secondary: "#27272a"
  accent: "#303034"
  muted-foreground: "#a1a1aa"
  border: "rgb(255 255 255 / 8%)"
  input: "rgb(255 255 255 / 16%)"
  field-fill: "rgb(255 255 255 / 4.8%)"
  destructive: "#f87171"
  destructive-fill: "rgb(248 113 113 / 60%)"
  focus-blue: "#60a5fa"
  blue: "#3b82f6"
  green: "#22c55e"
  yellow: "#eab308"
  red: "#ef4444"
  emerald: "oklch(76.5% 0.177 163.223)"
  amber: "oklch(82.8% 0.189 84.429)"
  violet: "oklch(60.6% 0.25 292.717)"
typography:
  reading:
    fontFamily: 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.25
  heading:
    fontFamily: 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.4
  title:
    fontFamily: 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.428571
  body:
    fontFamily: 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.428571
  field-mobile:
    fontFamily: 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.333333
  action:
    fontFamily: 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.333333
  identifier:
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace'
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.333333
rounded:
  base: "4px"
  sm: "6px"
  md: "8px"
  lg: "10px"
  xl: "14px"
  full: "calc(infinity * 1px)"
spacing:
  "1": "0.25rem"
  "1.5": "0.375rem"
  "2": "0.5rem"
  "3": "0.75rem"
  "4": "1rem"
  "5": "1.25rem"
  "6": "1.5rem"
components:
  button-primary:
    backgroundColor: "{colors.foreground}"
    textColor: "{colors.popover}"
    typography: "{typography.title}"
    rounded: "{rounded.md}"
    height: "36px"
    padding: "8px 16px"
  button-outline:
    backgroundColor: "{colors.field-fill}"
    typography: "{typography.action}"
    rounded: "{rounded.md}"
    height: "32px"
    padding: "0 10px"
  button-secondary:
    backgroundColor: "{colors.secondary}"
    textColor: "{colors.foreground}"
    typography: "{typography.action}"
    rounded: "{rounded.md}"
    height: "32px"
    padding: "0 12px"
  button-ghost:
    typography: "{typography.action}"
    rounded: "{rounded.md}"
    height: "24px"
    padding: "0 8px"
  button-link:
    textColor: "{colors.foreground}"
    typography: "{typography.action}"
    height: "24px"
    padding: "0 8px"
  button-destructive:
    backgroundColor: "{colors.destructive-fill}"
    textColor: "{colors.white}"
    typography: "{typography.title}"
    rounded: "{rounded.md}"
    height: "36px"
    padding: "8px 16px"
  input:
    backgroundColor: "{colors.field-fill}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    height: "36px"
    padding: "4px 12px"
  machine-navigation:
    typography: "{typography.action}"
    padding: "16px 0 0"
  badge-outline:
    textColor: "{colors.foreground}"
    typography: "{typography.action}"
    rounded: "{rounded.full}"
    padding: "2px 8px"
  card:
    backgroundColor: "{colors.card}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.xl}"
    padding: "{spacing.4}"
---

# Design System: Server Monitor

## Overview

**Creative North Star: "Server Monitor"**

The dashboard stays quiet so a change in a reading is easy to spot. On the CPU card, the number gives the current percentage and the line shows whether usage is rising. TV mode adds a usage ring. The unit stays beside the value, even on a phone.

Graphite cards sit on a black canvas. A fine outline separates adjacent measurements. A menu gets a lighter surface when it opens above them. This keeps the selected machine and its readings easy to find as the screen fills up.

**Key Characteristics**

- Graphite panels with fine borders.
- Bright tabular readings with smaller units and muted labels.
- Equal heights within a row and independent heights between rows.
- Color-coded trends with a subtle fill and an exact reading on hover.
- Visible depth reserved for floating controls.

## Colors

The [global theme](frontend/app/globals.css) supplies the neutrals. The [chart palette](frontend/lib/chartColors.ts) defines the fixed SVG colors and the thresholds for rings and usage lines. Keep literal SVG colors separate from the similarly named Tailwind utilities, which use OKLCH.

### Neutral

| Name | Token | Use |
| --- | --- | --- |
| Pure Black | `background` | Page and TV canvas. |
| Graphite | `card` | Readings, grouped tabs and settings. |
| Soft White | `foreground` | Card text and primary button fill. The shell inherits Tailwind zinc-100. |
| White | `white` | Headings, prominent readings and destructive button text. |
| Charcoal | `popover` | Open menus, command palette and text on a primary button. |
| Dark Zinc | `secondary` | Current tab, VMID badge and empty disk track. |
| Slate Gray | `accent` | Highlighted menu row. Ghost controls use half strength on hover. |
| Zinc Gray | `muted-foreground` | Muted copy, chevrons and focus rings. Many panel labels use Tailwind zinc-400. |
| Translucent White | `border`, `input`, `field-fill` | Card edge, control edge and control surface. The dark field uses 30% of the input color. |

### Signals and measurements

| Name | Use |
| --- | --- |
| Blue / Green | CPU and download lines use Blue. Memory and upload lines use Green. The usage ring has its own scale below. |
| Yellow / Red | High and critical utilization on rings. The CPU and Memory lines stay Yellow above 75%, including critical readings. |
| Emerald / Amber | Online or running machines use Emerald. Stale, paused and waiting machines use Amber. Power uses Amber for watts. |
| Violet | Process memory and ordinary swap use. |
| Light Red / Translucent Red | Invalid controls and the dark destructive action. Panel errors use Tailwind red-400. |
| Light Blue | Native link and summary focus outlines. |

**The Usage Ring Rule.** A CPU or Memory ring is Green through 50%, Blue above 50%, Yellow above 75% and Red above 90%. The number stays White through 75%, turns yellow above 75% and red above 90%. System Health uses the opposite direction. Its ten segments are red below 50, yellow from 50 to below 75 and emerald at 75 or higher.

## Typography

Use the system sans stack with antialiased text and tabular numerals for values that update in place. Reserve the system mono stack for identifiers and structured input such as request headers. The scale follows the work each label does.

| Role | Size / line height | Weight | Typical use |
| --- | --- | --- | --- |
| Reading | 24 / 30px | 600 | CPU and Memory percentages. Power uses a 32px line. The wide host strip uses 16px uptime values. |
| Heading | 20 / 28px | 600 | Settings, login title and All machines. |
| Title | 14 / 20px | 500 | Section headings and default button text. |
| Body | 14 / 20px | 400 | Machine names, form controls and service names. |
| Mobile field | 16 / 24px | 400 | Text inputs below 768px. |
| Label / Action | 12 / 16px | 400 / 500 | Supporting values and compact buttons. Metric labels and desktop tabs use 13px. |
| Identifier | 12 / 16px | 500 | Monospace VMIDs. |

Keep the percent sign smaller (14px) and on the number's baseline. Picker group headings use uppercase 11px text with 0.05em tracking. Ping axis labels and notification hints use 12px text. Ping reserves a separate right column for its scale.

## Layout

[MonitorShell](frontend/components/MonitorShell.tsx) fills the dynamic viewport. The header stays in normal flow. It is 48px high in its normal state and grows to accommodate connection notices or enlarged text. The main area below it scrolls, including machine navigation. Header and content share 16px side insets, increasing to 24px at 640px. Login centers a single card up to 384px wide with 20px padding. TV uses a full-height scrolling canvas and reserves 80px below the content for controls.

[LiveLayout](frontend/components/dashboard/LiveLayout.tsx) uses 12 columns, 16px gaps and stretched items. The default Live layout starts with a full-width host strip. Uptime and host details sit side by side when the card has at least 58rem of usable space. Smaller cards stack the details beneath uptime.

**Row height follows the tallest visible card in that row.** Expanding CPU, Network, Disk or Power adds a full-width detail panel after that row. Adjacent cards stay together.

[Layout rules](frontend/components/dashboard/layoutModel.ts) adjust the rendered spans without writing those changes to saved layouts. The default Live groups use these widths, expressed in columns.

| Group | 640–1023px | 1024–1279px | 1280px and up |
| --- | --- | --- | --- |
| CPU, Memory, Network, Power | Two pairs of 6 | Two pairs of 6 | 3 + 3 + 3 + 3 |
| Processes, Docker | 6 + 6 | 8 + 4 | 8 + 4 |
| Health, Disk, Ping | 6 + 6 then 12 | 4 + 4 + 4 | 4 + 4 + 4 |
| Summary | 12 | 12 | 12 |

Below 640px each card fills a row. Hidden or unavailable panels release their space to others in the same group. Saved arrangements keep their own order and width preferences. TV mode retains its independent layout with CPU, Memory and Uptime first and Power hidden by default.

Power switches its internal layout at a **container** width of 48rem. Use 4px increments for most spacing, 8px between related controls and 12px between a reading and its supporting section.

## Elevation & Depth

**The Panel Border Rule.** A resting card should be easy to distinguish by its border alone. Keep its surface flat. Floating menus use Charcoal, a separate outline and a larger shadow.

The command palette adds a 70% black scrim. The idle Ping overlay blurs only the chart and statistics so the panel title stays readable.

### Shadow vocabulary

| Tailwind shadow | Black layers, each at the listed opacity | Where |
| --- | --- | --- |
| xs | `0 1px 2px 0` at 5% | Inputs, outlined buttons and selects |
| md | `0 4px 6px -1px`, `0 2px 4px -2px` at 10% | Chart tooltip, select menu and drag preview |
| lg | `0 10px 15px -3px`, `0 4px 6px -4px` at 10% | TV toolbar |
| xl | `0 20px 25px -5px`, `0 8px 10px -6px` at 10% | Machine picker, command palette and TV settings |

Use the existing 150ms control transitions. Ring progress changes over 600ms and its stroke color over 300ms. Charts update without tweening between samples. Respect the existing motion-safe disclosure transitions and reduced-motion refresh indicator.

## Shapes

The theme radius starts at 10px. Cards and large popovers use 14px corners. Buttons, text fields and select triggers use 8px. Menu items use 6px in selects and 10px in the machine picker. Picker badges use 8px corners. Reserve fully rounded ends for status dots, compact badges and progress tracks.

Resting cards have a 1px border in 11% white. Inputs have a 1px border in 16% white. Interior dividers use 1px lines, typically 5–8% white. The 6px machine status dot sits beside a text label. The header connection dot is 8px.

## Components

The shared [shadcn/ui primitives](frontend/components/ui) use the New York style with Zinc neutrals. The [Live panel examples](.impeccable/design.json) use sample readings and names. Their color ramps are interpolated previews. The tokens above and the component sources define the actual interface.

### Buttons

A solid light action marks a commitment. Navigation and utilities stay quieter. [Button](frontend/components/ui/button.tsx) uses a 36px default height with 8px vertical and 16px horizontal padding. Compact heights are 24px and 32px. A leading icon reduces the horizontal padding.

| Variant | Example | Interaction |
| --- | --- | --- |
| Primary | Save | Soft White with Charcoal text. Hover uses 90% fill. |
| Outline | Edit layout | A 32px control with a 16px icon and 10px side padding. The field fill brightens to 8% white on hover. |
| Secondary | Live | A filled active tab with 12px side padding, reduced to 8px on phones. Hover uses 80% fill. |
| Ghost | Manage | Text on a transparent surface. Hover adds half-strength Slate Gray. |
| Link | Reload checks | Underlined retry text with a 4px underline offset. |
| Destructive | Confirm disconnect | A translucent red confirmation after Disconnect. The dark variant uses a stronger red focus ring. |

Buttons and fields use a 3px focus-visible ring at 50% Zinc Gray. Invalid controls use a Light Red border and 40% red ring. Disabled controls drop to 50% opacity. Hover and press share the same visual treatment. Keep pending and failed actions local to their control, as in the Docker refresh indicator and inline retry messages.

### Inputs and selects

Controls share a quiet inset surface. A [text field](frontend/components/ui/input.tsx) is 36px tall with 12px horizontal and 4px vertical padding. [Select](frontend/components/ui/select.tsx) keeps a trailing chevron and truncates the value. Its menu has 4px inner padding, a highlighted keyboard selection and a check beside the selected option. Use visible labels in settings and muted helper text underneath.

### Navigation and overlays

The [machine picker](frontend/components/machines/MachinePicker.tsx) anchors the navigation. Below 1024px, the command palette sits beside the picker and the tabs wrap below them. The picker takes the remaining width below 768px, then measures 224px and reaches 256px at 1280px. Its search menu opens 6px away, up to 384px wide with 24px total viewport clearance. Use an opaque Charcoal menu above the charts. Group machines by type and align their IDs and status labels. Keep the current machine blue with a check mark while the keyboard highlight moves between results. Focus search on desktop and wait for a tap in the field on touch screens.

Use 4px gaps inside the tab group and fill the current tab. On phones the machine views wrap into two rows when the picker is present. Machine navigation tabs and search controls have a minimum height of 44px on coarse pointers. The [command palette](frontend/components/CommandPalette.tsx) opens with ⌘K or Ctrl+K at 10dvh from the top. It is centered horizontally and limited to the smaller of 92vw and 544px. Keep keyboard focus visible when returning to the trigger.

### Badges and data rows

An outlined HTTP badge keeps the status code separate from latency. It uses 2px vertical and 8px horizontal padding. VMIDs use a compact Dark Zinc rectangle with 6px side padding. Align table headers and data rows with the same gaps and numeric column widths. Truncate long names before shortening measurements.

### Metric cards and graphs

[Panel labels](frontend/components/dashboard/PanelLabel.tsx) pair a 16px Lucide icon with the visible name, separated by 8px. Reuse the icon for expanded details and unavailable readings. Icons use Zinc Gray, with Amber for Power. Hide decorative icons from screen readers.

A [card](frontend/components/ui/card.tsx) starts with 16px padding. Hovering a card with a full-card detail button brightens the border to 25% white. An expanded panel uses a blue border. In edit mode and on cards without a detail button, keep the resting border. In TV mode the [CPU card](frontend/components/dashboard/CpuPanel.tsx) places a 52px ring with a 4px stroke 16px from the reading. The top-right chevron turns when the detail panel opens. A thin divider separates the load and temperature values below.

[Trend charts](frontend/components/ui/TrendChart.tsx) use the [shadcn chart container](frontend/components/ui/chart.tsx), a 1.8px line, a faint vertical fade and a dot at the latest reading. Live reserves 64px for CPU, Memory, Disk, Network and Power, and 80px for Ping. TV keeps CPU and Memory at 28px and Network at 32px. Plot green uploads and blue downloads on one scale. Show the timestamp in the tooltip when the source supplies one. Clicking a plot keeps the card's usual action.

[History](frontend/components/dashboard/HistoryChart.tsx) shows minute averages with a switchable minimum-to-maximum band. Keep missing intervals open. Use the same units in the tooltip, axis labels and Details.

## Do's and Don'ts

### Do:

- **Do** keep the 48px header above the scroll area and align its edges with the content.
- **Do** match card heights within each row and leave 16px between cards.
- **Do** keep names, values and units aligned when readings change.
- **Do** show a dash for an unavailable power reading and preserve a measured 0.0 W.

### Don't:

- **Don't** use raised shadows on resting cards.
- **Don't** use glow or shadows behind readings, or connect samples across gaps in coverage.
- **Don't** outline every navigation tab or let the header cover the first row.
- **Don't** shrink the Ping plot to make room for axis labels.
