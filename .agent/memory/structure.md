# File structure

- backend/beszel holds the authenticated upstream client, independent quotas, settings and shared Live and Snapshot responses. stream.go reads SSE and retries interrupted connections.
- backend/handlers/fleet_live.go merges Live and Snapshot readings. fleet.go projects machine values and serves overview, machine and history routes. ws.go handles authenticated /ws. history.go persists distinct samples. fleet_alerts.go and delivery.go connect ntfy rules and delivery.
- backend/handlers/settings.go owns versioned layout, TV and preference storage. backend/power manages the optional plug. backend/handlers/local.go combines resource collectors from backend/collectors, which also provides HTTP health and authenticated TCP probes.
- frontend/components/machines owns the shared overview provider, machine picker and Beszel settings. frontend/app/dashboard/page.tsx routes Live, Details, History, TV and fleet screens.
- frontend/components/fleet/MachineGrid.tsx renders the default All machines cards, alerts and shortcuts. FleetInventory shares filters between cards and the table. DashboardLink and useMonitorNavigation update same-page dashboard queries through browser history to avoid restoring a previous machine from a prefetched route.
- frontend/components/dashboard/MachineCards.tsx routes standalone readings to LocalDashboard and Beszel readings to BeszelCards. Both use LiveLayout, MachineStrip and shared resource panels. snapshot.ts computes the health score and maintains a 60-second window per live machine in MachineProvider. Snapshot charts use the last hour of history. frontend/components/fleet/FleetInventory.tsx renders cross-system tabs.
- frontend/demo supplies isolated fixtures for bun run demo.
- The root Compose file is production. The dev file builds from source. backend/docker-compose.yml supports a pinned release.
- API routes and settings are documented in backend/docs/fleet.md, settings.md, notifications.md and passkey.md.
