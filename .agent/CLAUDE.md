# monitor-server — Guide for Claude

## Language

All content in `.agent/` (this file and everything under `.agent/memory/`) must be written in English, regardless of what language the user's prompts are in. If the user writes in Thai, respond in Thai, but persist memory in English.

## Read memory before project work

Before changing or investigating the project:

1. Read `.agent/memory/MEMORY.md` for an overview
2. Read only the memory files relevant to the task
3. Verify volatile facts against the current code; code and configuration are the source of truth

Skip this for unrelated conversation or simple questions that do not depend on the repository.

## Keep memory current

Update `.agent/memory/` when a change materially affects future work:
- Adding/removing a component, route, dependency, or environment variable
- Adding an API route or changing a data structure
- Making an architecture or design decision
- The user says they like or dislike something
- Fixing a bug whose cause wasn't obvious

Do not record routine edits, temporary tool failures, or a chronological play-by-play. Update the current-state files instead of leaving contradictory facts. Historical context belongs in `decisions.md` only when its reasoning will matter later. Never store secrets or values from `.env` files.

Memory files to maintain:
- `project.md` — stack overview, architecture, env vars
- `structure.md` — current file tree + API routes
- `decisions.md` — reasoning behind what was or wasn't done
- `feedback.md` — things the user likes/dislikes

## Stack

- **Backend**: Go + Gin, SQLite, Alpine Docker, local gopsutil sampling and optional Beszel Snapshot API
- **Frontend**: Next.js 16, Tailwind CSS v4, TypeScript, bun
- **Realtime**: WebSocket (`/ws?view=overview&token=…`)
- **Deploy**: Root `docker-compose.yml` follows the GHCR release

## Rules to follow

| Topic | Do | Don't |
|--------|-----|--------|
| Package manager | `bun`, `bunx` | `npm`, `npx` |
| Styling | Tailwind utility classes | CSS-in-JS, inline styles |
| Graph | Line only | gradient fill, shadow |
| Docker config | Keep production, dev and backend Compose in sync | Edit only the root compose file |
| Desktop layout | Shared `MonitorShell`, 48px header, equal card heights within each row + health footer | Change layout without asking |

## Verification

- Backend: run `go test ./...` from `backend/`
- Frontend: run `bunx tsc --noEmit` and the relevant `bun run` checks from `frontend/`
- Report checks that were not run; do not preserve resolved verification gaps as current warnings
