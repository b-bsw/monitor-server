# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

The primary user is a homelab owner who manages their own Linux servers,
Proxmox hosts, virtual machines and LXC containers. Their setup can range from
one standalone Linux machine to several Proxmox clusters.

## Product Purpose

Help the owner check their main machine in real time as soon as they open the
dashboard. They should be able to tell whether it is healthy, how recent the
readings are and what changed. When something looks unusual, they can switch
directly to another host or guest and compare readings.

## Positioning

Monitor opens a standalone Local dashboard by default. Operators can switch to a Beszel Snapshot API for multi-machine monitoring. The backend performs HTTP checks independently. An up machine can have a failed service check.

## Operating Context

- Local shows resources visible to the backend and omits fleet navigation.
- When Beszel is enabled, choose the primary machine in **Settings → Beszel**. A direct link takes precedence. If the primary machine is absent the dashboard opens **All machines**.
- Search by name, ID or machine type. Inspect resource readings, temperature sensors, primary disk and Docker containers. Compare machines or review seven days of history.
- Use TV mode on trusted signed-in displays. Manage monitored systems in Beszel.

## Capabilities and Constraints

- Use the system ID for identity. Name suffixes provide display categories only.
- Distinguish Hub status from sample freshness and Docker reporting. Preserve measured zero and show missing values as unavailable.
- Dashboard and TV layouts are independent. A saved machine override takes
  priority over shared settings. Operators can cancel an edit before saving.
- HTTP checks run from the backend. Optional Tuya power monitoring measures
  the plug assigned to one machine. Keep **Power** available before setup and
  show a dash when no valid reading exists.

## Brand Commitments

Use **Server Monitor** for the product name and **Monitor** in the shared
header. Preserve the familiar dashboard and navigation across Linux, Proxmox
and Settings. Keep the existing English labels and Thai search terms in the
command palette.

## Product Principles

1. Make the main machine's live status the first thing the owner can check.
   Keep the selected machine and measurement source clear when switching.
2. Make the core monitoring workflow useful on Linux alone. Add detail when a
   snapshot or integration supplies it.
3. Show what was measured, when it was measured and what remains unknown.
4. Keep infrastructure control in the tools that own it. Monitor owns monitoring
   settings and preferences.

## Accessibility & Inclusion

Preserve keyboard access to machine selection, the command palette and layout
editing. Keep touch navigation usable on phones. TV controls must be reachable
by keyboard, pointer and touch, including when fullscreen is unavailable.

## Evidence on Hand

- [Product workflows and deployment](README.md)
- [Beszel discovery, snapshot coverage and data limits](backend/docs/fleet.md)
- [Shared settings, per-machine overrides and power readings](backend/docs/settings.md)
- [Machine navigation](frontend/components/MonitorShell.tsx) and [command search](frontend/components/CommandPalette.tsx)
- [Product name and installed app icons](frontend/public/manifest.json)
