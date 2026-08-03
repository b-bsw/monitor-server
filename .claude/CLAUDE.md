# monitor-server — Guide for Claude

## Language

All content in `.claude/` (this file and everything under `.claude/memory/`) must be written in English, regardless of what language the user's prompts are in. If the user writes in Thai, respond in Thai, but persist memory in English.

## Always read memory before starting work

Before doing anything, always read the files in `.claude/memory/`:

1. Read `MEMORY.md` for an overview
2. Read whatever files are relevant to the task at hand

## Write memory every time something changes

Update `.claude/memory/` immediately when:
- Adding/editing/removing a file or component
- Adding an API route or changing a data structure
- Making an architecture or design decision
- The user says they like or dislike something
- Fixing a bug whose cause wasn't obvious

Memory files to maintain:
- `project.md` — stack overview, architecture, env vars
- `structure.md` — current file tree + API routes
- `decisions.md` — reasoning behind what was or wasn't done
- `feedback.md` — things the user likes/dislikes

## Stack

- **Backend**: Go + Gin, Alpine Docker
- **Frontend**: Next.js 16, Tailwind CSS v4, TypeScript, bun
- **Realtime**: WebSocket (`/ws?token=`)
- **Deploy**: `backend/docker-compose.yml` is the real production config

## Rules to follow

| Topic | Do | Don't |
|--------|-----|--------|
| Package manager | `bun`, `bunx` | `npm`, `npx` |
| Styling | Tailwind utility classes | CSS-in-JS, inline styles |
| Graph | Line only | gradient fill, shadow |
| Docker config | Edit `backend/docker-compose.yml` first | Edit only the root compose file |
| Desktop layout | `h-screen` + 4-row grid | Change layout without asking |
