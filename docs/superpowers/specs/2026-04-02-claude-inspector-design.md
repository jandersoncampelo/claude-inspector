# Claude Inspector -- Design Spec

**Date:** 2026-04-02
**Status:** Approved

## Overview

Desktop application (Electron) that provides a structured, visual view of the `~/.claude` directory. Two primary goals: **usage monitoring** (understand how Claude Code is being used across projects) and **educational overview** (understand the anatomy of the `.claude` directory and what each file/folder does).

Personal tool first, potentially open source later.

## Architecture

**Monorepo Enxuto** -- Nx workspace with 2 projects:

```
claude-control/
  apps/
    electron/          -- Electron main process (filesystem access, IPC)
    claude-inspector/  -- React SPA (renderer, all 4 views)
  nx.json
  package.json
  tsconfig.base.json
```

### Electron Main Process (`apps/electron/`)

Sole layer with filesystem access. Reads `~/.claude` and exposes structured data to the renderer via IPC.

**Services:**

- **FileSystemService** -- Reads `~/.claude` with `fs/promises`, calculates directory sizes recursively, optional `fs.watch` for live updates.
- **JsonParserService** -- Parses `settings.json`, `stats-cache.json`, `history.jsonl` (streaming), tasks, sessions, projects metadata.
- **IPC Handlers** -- Exposes data via `contextBridge` with typed channels.

### React Renderer (`apps/claude-inspector/`)

SPA with 4 views, navigated via tabs/sidebar. Dark theme by default.

**Stack:** React 19 + React Router 7 + Recharts + Tailwind CSS 4.

## IPC Channels

| Channel | Direction | Returns |
|---|---|---|
| `get-directory-tree` | renderer → main | Tree with recursive sizes |
| `get-disk-usage` | renderer → main | Flat list of path + size for treemap |
| `get-projects` | renderer → main | Project list with metrics (sessions, tasks, plans, last activity, size) |
| `get-stats` | renderer → main | Parsed stats-cache.json + history.jsonl aggregations |
| `get-settings` | renderer → main | settings.json + hooks + plugins + skills metadata |
| `get-anatomy` | renderer → main | Metadata + descriptions for each directory/file |
| `fs-changed` | main → renderer | Push notification when `.claude` changes |

No state management library -- `useState` + `useContext` is sufficient. Data is read on demand, no caching layer.

## Views

### 1. Treemap (Disk Space)

Proportional block visualization of directory sizes. Largest consumers immediately visible (projects/ 597MB, downloads/ 127MB, telemetry/ 34MB, etc.).

**Features:**
- Drill-down: click a block to zoom into subdirectories
- Detail panel: click shows size, file count, percentage of total, top sub-items
- Breadcrumb navigation for drill-down path
- Color-coded by category

**Data source:** `get-disk-usage` IPC channel (recursive `fs.stat`).

### 2. Projects Dashboard

Overview of all 39+ projects tracked in `~/.claude/projects/`.

**Features:**
- Global stats bar: total projects, total commands (history.jsonl), total sessions, total plans
- Project cards: name, last activity, session count, disk size, plan count
- Sort by: size, last use, session count
- Filter by name
- Click to expand: shows session list with timestamps, tasks per session

**Data sources:** `get-projects` + `get-stats` IPC channels. Projects parsed from `projects/` directory structure (path-encoded names → human-readable). Sessions from `sessions/`, tasks from `tasks/`, history from `history.jsonl` (grouped by project field).

### 3. Anatomy Map (Educational)

Interactive diagram explaining every directory and file in `~/.claude`. Organized into 4 color-coded categories:

- **Core** (blue): `settings.json`, `history.jsonl`, `sessions/`, `.credentials.json`
- **Extensions** (green): `plugins/`, `skills/`, `hooks/`, `commands/`
- **GSD Framework** (amber): `agents/`, `get-shit-done/`, `plans/`, `tasks/`, `todos/`
- **Data & Cache** (purple): `projects/`, `debug/`, `telemetry/`, `file-history/`, `cache/`, `shell-snapshots/`, `backups/`, `usage-data/`

**Features:**
- Click any item to see: description, purpose, file format, size, file count, key fields/structure
- Relationship highlights: clicking an item highlights related items (e.g., clicking `hooks/` highlights `settings.json` where hooks are configured)
- Static content (descriptions) bundled in the app, dynamic metrics (sizes, counts) read from filesystem

**Data source:** `get-anatomy` IPC channel (combines static descriptions + live filesystem metrics).

### 4. Config Viewer

Organized view of all configuration and customization in `.claude`.

**Tabs:**
- **Settings** -- `settings.json` parsed into sections: permissions (18 rules), env vars, preferences
- **Hooks** -- List of 5 JS hooks with event type, file path, description
- **Plugins** -- 4 installed plugins with version, size, status
- **Skills** -- 35 custom skills with name, category, description
- **Agents** -- 18 GSD agent definitions with role descriptions

**Features:**
- Each item shows a human-readable summary + badge (active/count/category)
- Expand to see raw JSON
- Contextual explanation of what each config field does

**Data source:** `get-settings` IPC channel.

## Tech Stack

| Layer | Technology | Version |
|---|---|---|
| Monorepo | Nx | 21 |
| Framework | React | 19 |
| Desktop | Electron | 35+ |
| Styling | Tailwind CSS | 4 |
| Charts | Recharts | latest |
| Routing | React Router | 7 |
| Build | Vite + electron-builder | latest |
| Language | TypeScript (strict) | 5.7+ |

## What We Are NOT Building

- No backend server -- Electron main process handles all data access
- No database -- direct JSON/JSONL file reads
- No state management library -- useState/useContext only
- No tests initially -- validate concept first
- No light theme -- dark only
- No editing capabilities -- read-only viewer
- No real-time streaming -- manual refresh + optional fs.watch

## Target `.claude` Structure

The app reads from the user's `~/.claude` directory. Key files and their formats:

- `settings.json` -- JSON object with permissions, hooks, plugins, env
- `history.jsonl` -- JSONL, each line: `{display, pastedContents, timestamp, project}`
- `stats-cache.json` -- JSON with `dailyActivity[]` array (date, messageCount, sessionCount, toolCallCount)
- `projects/` -- Subdirs named `C--{path}`, each containing session UUID dirs with `subagents/`
- `sessions/` -- JSON files named `{pid}.json` with session metadata
- `tasks/` -- Subdirs by session ID, containing task JSON files
- `plans/` -- Markdown files with whimsical names
- `plugins/` -- `data/`, `cache/`, `marketplaces/` subdirs
- `skills/` -- 35 subdirs, each a skill implementation
- `hooks/` -- 5 JS files
- `agents/` -- 18 MD files with `gsd-{role}.md` naming

## Design Decisions

1. **Electron over web+backend** -- Direct filesystem access without a server process. Simpler architecture, better UX for a personal desktop tool.
2. **Nx monorepo with 2 projects** -- Clean separation of main/renderer without over-engineering into libs. Easy to extract libs later if needed for open source.
3. **Recharts for treemap** -- Has native Treemap component, lightweight, React-first. No need for D3 directly.
4. **No state management** -- Data is mostly read-once-display. No complex state interactions between views. useContext for shared config (theme, claude path) is enough.
5. **Dark theme only** -- Matches the terminal-centric audience. Simplifies styling.
6. **Static anatomy descriptions** -- Bundled in the app as a JSON/TS map. More reliable than trying to infer descriptions dynamically.
