# monitor-server Memory Index

- [Project Overview](project.md) — current stack, architecture, authentication, cache intervals, environment variables, and deployment notes
- [File Structure](structure.md) — current major file tree and API routes
- [Design Decisions](decisions.md) — durable reasoning and tradeoffs from sessions 1–9 and later architecture changes
- [User Feedback](feedback.md) — established UI, tooling, and interaction preferences

Current verification (2026-09-23): `go test ./...`, frontend TypeScript, ESLint, and production build passed. `go test -race ./...` passed with the installed macOS 26.5 SDK selected explicitly. Browser checks passed at desktop/mobile widths with mocked APIs (save, test, token retention/removal, no overflow/runtime errors). Live ntfy delivery and external watchdog deployment still require the operator's destination and separate host.

Docker Refresh verification (2026-10-07): Go tests and race detector passed with macOS 26.5 SDK selected; frontend TypeScript, ESLint, and production build passed. Automated tests cover Docker additions/removals, empty lists, collector timeout/unavailability, JWT rejection, immutable snapshots, concurrent automatic/manual publication, and a temporary mocked-hook check for repeated clicks, error/retry, and stale delivery ordering.
