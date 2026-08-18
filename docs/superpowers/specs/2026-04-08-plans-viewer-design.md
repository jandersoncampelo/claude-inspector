# Plans Viewer

**Date:** 2026-04-08
**Status:** Approved
**Scope:** New page in Claude Inspector to list and visualize plan files from `~/.claude/plans/`.

---

## Overview

Add a Plans page to Claude Inspector with a master-detail layout: a filterable list of plan files on the left and a markdown-rendered preview on the right. Plans are standalone markdown files generated during Claude Code plan mode sessions.

---

## Data Layer

### New IPC Channels

| Channel | Input | Output | Description |
|---------|-------|--------|-------------|
| `get-plans` | — | `PlanInfo[]` | Lists all `.md` files from `~/.claude/plans/` with metadata |
| `get-plan-content` | `{ planFile: string }` | `{ content: string }` | Reads the raw markdown content of a single plan file |

### New Types

```typescript
interface PlanInfo {
  fileName: string;      // noble-wandering-rose.md
  displayName: string;   // Noble Wandering Rose
  modifiedAt: number;    // unix ms timestamp
  sizeBytes: number;
}
```

### Service: PlanService

New file `apps/electron/src/services/plan-service.ts`.

**Responsibilities:**
- Read `~/.claude/plans/` directory
- List `.md` files with fs metadata (mtime, size)
- Convert file names to display names: strip `.md`, replace hyphens with spaces, title-case
- Read individual plan file content
- Validate that requested plan file is within the plans directory (path traversal protection)

---

## Frontend

### Route

| Route | Component | Description |
|-------|-----------|-------------|
| `/plans` | `PlansPage` | Master-detail plan viewer |

### Sidebar

New item "Plans" with icon `☰`, positioned between Projects and Token Usage:

```typescript
{ to: '/plans', label: 'Plans', icon: '☰' }
```

### Page Layout (`plans-page.tsx`)

Flex layout with two panels:

- **Left panel (~30% width):** Search input + scrollable list of plans sorted by `modifiedAt` desc
- **Right panel (~70% width):** Markdown-rendered content of the selected plan, or empty state placeholder

### Components

| Component | File | Responsibility |
|-----------|------|---------------|
| `PlansPage` | `pages/plans-page.tsx` | Master-detail page, manages selected plan state |
| `PlanList` | `components/plan-list.tsx` | Filterable list of plans with search input |
| `PlanViewer` | `components/plan-viewer.tsx` | Renders plan markdown using `react-markdown` |

### Search/Filter

- Text input at the top of the list panel
- Client-side filter on `displayName` (case-insensitive substring match)
- Instant filtering as user types

### Styling

Follows existing dark theme conventions:
- Background: `bg-slate-950` / `bg-slate-900`
- Text: `text-slate-200` / `text-slate-400`
- Selected item: `bg-slate-800 border-l-2 border-blue-500`
- Markdown content: standard prose styling with Tailwind

### Reused Dependencies

- `react-markdown` — already installed, used by `ChatMessage`
- `useIpc` hook — standard data fetching pattern
- `Breadcrumb` component — page header

---

## Data Source

All data comes from `~/.claude/plans/*.md`. These are standalone markdown files with whimsical procedurally-generated names (e.g., `noble-wandering-rose.md`, `dazzling-drifting-simon.md`). They contain implementation plans with headings, checklists, code snippets, and structured steps.
