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

Monitor combines the backend's local measurements, read-only Proxmox inventory
and optional Linux agent reports. A guest can appear in inventory before an
agent is installed. An agent can then report what is happening inside that
guest, or monitor a standalone Linux machine without Proxmox.

For example, Proxmox can report that an LXC is running while an HTTP check from
the backend times out. Both observations can be true. Keep their sources and
scope clear so the operator can decide what to investigate.

## Operating Context

- Choose the main machine in **Settings → Machines → Default machine**.
  A normal dashboard visit opens its **Live** view. A direct machine link
  takes precedence. If the default machine is missing from inventory, the
  dashboard falls back to **Local**.
- Switch machines as needed by searching for a name, IP address, machine ID
  or VMID. Use **All machines** for a broader comparison.
- Follow a change from **Alerts** or an ntfy notification into **Details** and
  **History**. Inspect processes, disks, interfaces, ports or containers where
  the selected machine reports them.
- Check the same deployment from a desktop or phone. Use **TV mode** on a
  trusted, signed-in display to watch one machine or rotate through several.
- Configure monitoring in **Settings**. Add and manage Proxmox hosts and guests
  in Proxmox. Configure discovery and Linux agent credentials on the server.

## Capabilities and Constraints

- **Local** describes what the monitoring backend can observe. In Docker,
  visible mounts and network interfaces can differ from the host's. A native
  agent can provide host measurements.
- Linking Local to a Proxmox machine combines the picker entry. The two sources
  retain separate measurements, history, alerts and settings.
- Collected details depend on the source, permissions and available tools.
  Distinguish a stopped guest, stale inventory, a missing agent report and a
  failed service check. A measured zero is meaningful.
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
   cluster, agent or integration supplies it.
3. Show what was measured, when it was measured and what remains unknown.
4. Keep infrastructure control in the tools that own it. Monitor owns monitoring
   settings and preferences.

## Accessibility & Inclusion

Preserve keyboard access to machine selection, the command palette and layout
editing. Keep touch navigation usable on phones. TV controls must be reachable
by keyboard, pointer and touch, including when fullscreen is unavailable.

## Evidence on Hand

- [Product workflows and deployment](README.md)
- [Proxmox discovery, agent coverage and data limits](backend/docs/fleet.md)
- [Shared settings, per-machine overrides and power readings](backend/docs/settings.md)
- [Machine navigation](frontend/components/MonitorShell.tsx) and [command search](frontend/components/CommandPalette.tsx)
- [Product name and installed app icons](frontend/public/manifest.json)
