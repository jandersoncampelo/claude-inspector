# Global Search

**Date:** 2026-08-14
**Status:** Approved
**Scope:** Wire up the decorative `SearchField` shell into a working global search across session messages, plan files, and project names, surfaced via a ⌘K command palette.

---

## Overview

The console header already renders a `SearchField` (`components/core/search-field.tsx`) that is explicitly a display-only shell — "no search is wired up yet." This spec defines a full global search: a server-side scan over `~/.claude` content (session JSONL messages, plan markdown, project names) and a client-side command palette overlay triggered by ⌘K / clicking the header field.

---

## Data Layer

### New IPC Channel

| Channel | Input | Output | Description |
|---------|-------|--------|-------------|
| `search` | `{ query: string, limit?: number }` | `SearchResult[]` | Case-insensitive substring search across sessions, plans, and projects |

### New Type

```typescript
export interface SearchResult {
  type: 'session' | 'plan' | 'project';
  title: string;          // display title (session id, plan display name, project name)
  snippet: string;        // text window around the match, prefixed/suffixed with … if truncated
  projectRawName?: string; // session/project results — join key for the drawer
  sessionFile?: string;    // session results — opens the session drawer
  planFile?: string;       // plan results — selects the plan in the PlansPanel
  timestamp: number;       // unix ms of the matched item, for recency sorting
}
```

### Service: SearchService

New file `apps/server/src/services/search-service.ts`.

**Responsibilities:**
- Normalize query (trim, lowercase, reject < 2 chars)
- **Projects:** enumerate `~/.claude/projects/` dirs, substring-match the decoded display name
- **Plans:** read each `~/.claude/plans/*.md`, substring-match file content
- **Sessions:** stream each `projects/<project>/*.jsonl` line-by-line, extract text from `message.content` (string, `text` blocks, `thinking` blocks — skip `tool_use`/`tool_result` JSON noise), substring-match
- Build a snippet (±60 chars around the match, `…`-truncated)
- Merge all results, sort by `timestamp` desc, slice to `limit` (default 50)
- Early-exit per category and per file once `limit` is reached

**Performance characteristics:** zero state, zero index, read-on-demand — consistent with every other IPC channel. Scans all JSONL on each query; mitigated by client-side 300 ms debounce, 2-char minimum, and result cap. Adequate for personal-scale `~/.claude` corpora.

---

## Frontend

### Command Palette

A modal overlay (`components/search/search-palette.tsx`) triggered by:
- Clicking the existing `SearchField` in the header
- Pressing ⌘K (macOS) / Ctrl+K (other platforms) anywhere on the console

**Layout:**
- Semi-transparent scrim backdrop (click to close)
- Centered panel: autofocus `<input>` at top, scrollable results list below
- Results grouped by type with a colored badge (Sessão / Plano / Projeto)
- Each row shows `title` (muted) and `snippet` (with the query context)
- Loading indicator while the debounced request is in flight
- Empty-state message when the query is too short or yields no results

**Keyboard navigation:**
- `↑` / `↓` — move active row
- `Enter` — select active row
- `Escape` — close palette

### Navigation on result pick

| Result type | Action |
|-------------|--------|
| `session` | `setSearchParams({ project: projectRawName, session: sessionFile })` — opens the session drawer |
| `project` | `setSearchParams({ project: projectRawName })` — opens the drawer at the session list |
| `plan` | `setSelectedPlan(planFile)` — selects the plan in the right-column `PlansPanel` |

### Debounced Search Hook

New file `hooks/use-search.ts`. Debounces the query 300 ms, cancels in-flight requests on new input, short-circuits for queries < 2 chars. Returns `{ results, loading }`.

### Wiring

- `ConsoleHeader` gains an `onSearchClick` prop, passed through to `SearchField.onClick`.
- `ConsolePage` owns `searchOpen` state, the ⌘K `keydown` listener, and renders `<SearchPalette>`.
- `SearchField` JSDoc updated — no longer a "display-only shell."

---

## Reused Dependencies

- `useIpc` / `window.api.invoke` — standard data-fetching surface
- `readline.createReadStream` — same streaming pattern as `SessionParserService`
- Existing `setSearchParams` drawer-open pattern from `ConsolePage`
- Existing dark-theme tokens (`bg-slate-950/900/800`, `text-slate-200/500`)

---

## Data Source

Same `~/.claude` tree the rest of the inspector reads:
- `~/.claude/projects/<encoded-name>/*.jsonl` — session transcripts
- `~/.claude/plans/*.md` — plan files
- `~/.claude/projects/` directory names — project names
