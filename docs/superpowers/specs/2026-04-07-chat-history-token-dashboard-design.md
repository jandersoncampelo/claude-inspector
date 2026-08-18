# Chat History, Token Dashboard & Plan Viewer

**Date:** 2026-04-07
**Status:** Approved
**Scope:** Expand Projects page with session drill-down, chat replay, and plan viewing. Add Token Usage dashboard.

---

## Overview

Extend Claude Inspector to let users browse chat history, view token consumption at multiple levels (session, project, global), and read Plan mode entries -- all sourced from the `.jsonl` session files in `~/.claude/projects/`.

Two main changes:
1. **Projects page expansion** -- drill-down from project to sessions to full chat replay
2. **Token Usage dashboard** -- new sidebar page with aggregated analytics and charts

---

## Data Layer

### New IPC Channels

| Channel | Input | Output | Description |
|---------|-------|--------|-------------|
| `get-session-messages` | `{ projectPath, sessionFile }` | `SessionMessage[]` | Parses a single JSONL file, returns all messages |
| `get-token-analytics` | `{ days?: number }` | `TokenAnalytics` | Aggregates tokens across all projects for dashboard |

### New Types

```typescript
interface SessionMessage {
  type: 'user' | 'assistant' | 'system' | 'tool_call' | 'tool_result';
  timestamp: string;
  content: string;
  toolName?: string;
  toolInput?: unknown;
  toolResult?: unknown;
  usage?: {
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    cacheWriteTokens: number;
  };
  costUSD?: number;
}

interface SessionDetail extends SessionInfo {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  costUSD: number;
  durationMinutes: number;
  messageCount: number;
  model?: string;
  hasPlan?: boolean;
}

interface TokenAnalytics {
  totals: {
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    cacheWriteTokens: number;
    costUSD: number;
    sessions: number;
    messages: number;
  };
  daily: Array<{
    date: string;
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    costUSD: number;
    sessions: number;
  }>;
  byProject: Array<{
    project: string;
    inputTokens: number;
    outputTokens: number;
    costUSD: number;
    sessions: number;
  }>;
}
```

### New Service: SessionParserService

Located in `apps/electron/src/services/session-parser.ts`. Ports the logic from `tools/analyze-claude-sessions.ps1` to TypeScript.

**Message classification rules:**
- `entry.type === 'human'` or `entry.role === 'user'` -> user message
- `entry.type === 'assistant'` with `entry.message.content` as text -> assistant message
- `entry.message.content` containing `type: 'tool_use'` blocks -> tool call (extract name + input)
- `entry.type === 'tool_result'` -> tool result (extract output)
- `entry.type === 'system'` -> system message
- `entry.message.usage` present -> extract tokens (input, output, cache_read, cache_creation)
- `entry.costUSD` present -> extract cost
- Plan mode detection: look for `EnterPlanMode`/`ExitPlanMode` in tool calls

**Performance strategy:**
- **Session listing** (level 2): read JSONL once, extract only metadata (timestamps, tokens, cost) without storing message content
- **Chat replay** (level 3): read full JSONL on demand, only when user clicks a session
- **Analytics**: aggregate metadata from all projects, in-memory cache in main process (invalidate on refresh)

---

## Projects Page Expansion

### Stats Bar (top)

Add two new stat cards to existing bar:
- **Total Tokens** -- sum of input+output across all sessions of the selected project
- **Total Cost** -- aggregated USD cost

### Project Card

Existing cards gain additional info:
- Total tokens for the project
- Total cost USD
- Last session with duration

### Drill-Down (3 levels)

**Level 1 -- Project list** (existing, enhanced with new stats)

**Level 2 -- Session table** (`/projects/:projectName`)
Sortable table with columns:
- Start date/time
- Duration
- Messages
- Input tokens / Output tokens
- Cache read
- Cost USD
- "Plan" badge if session used Plan mode

**Level 3 -- Chat replay** (`/projects/:projectName/:sessionFile`)

Header with session summary (project, date, duration, total tokens, cost).

Chronological message list with chat-style visual:
- **User messages**: right-aligned, differentiated background
- **Assistant messages**: left-aligned, markdown rendered
- **System messages**: centered, subtle background, collapsible
- **Tool calls**: collapsible block showing tool name, formatted JSON input
- **Tool results**: collapsible block with formatted JSON/text output
- **Plan entries**: highlighted with specific icon/badge

Cumulative token bar (sidebar or footer) showing running total as user scrolls.

Back button to return to session list.

### Breadcrumb Navigation

Visible on sub-routes: `Projects > ProjectName > Session 2026-04-07 14:32`

---

## Token Usage Dashboard (New Page)

### Position

New sidebar item "Token Usage" between Projects and Anatomy, with bar-chart icon.

### Layout

**Top -- Filters and summary:**
- Period selector: 7d / 30d / 90d / All time
- Global stat cards: Total Tokens, Total Cost (USD), Total Sessions, Avg Tokens/Session

**Section 1 -- Temporal trend (Line Chart):**
- X-axis: dates
- Y-axis: tokens
- Separate lines for input, output, cache read
- Tooltip showing values + day cost
- Automatic granularity: daily for 7d/30d, weekly for 90d+

**Section 2 -- Consumption by project (Bar Chart):**
- Horizontal bars, sorted largest to smallest
- Stacked bars: input (blue), output (green), cache read (gray)
- USD cost label beside each bar
- Top 10 projects, rest grouped as "Others"

**Section 3 -- Type breakdown (Donut Chart):**
- Donut showing proportion: Input vs Output vs Cache Read vs Cache Write
- Center shows total token count
- Legend with absolute values and percentages

**Section 4 -- Detailed table:**
- All projects: name, sessions, messages, input tokens, output tokens, cache read, cost USD
- Sortable by any column
- Click project navigates to `/projects/:projectName`

---

## New React Components

| Component | Responsibility |
|-----------|---------------|
| `session-table.tsx` | Sortable session table for a project |
| `chat-replay.tsx` | Replay container -- header + message list |
| `chat-message.tsx` | Renders individual message by type |
| `tool-call-block.tsx` | Collapsible tool call block with formatted JSON |
| `plan-badge.tsx` | Visual badge for Plan mode sessions |
| `breadcrumb.tsx` | Breadcrumb navigation for drill-down |
| `token-dashboard.tsx` | Dashboard page with all charts |
| `period-selector.tsx` | Period selector (7d/30d/90d/all) |
| `token-line-chart.tsx` | Temporal trend line chart |
| `project-bar-chart.tsx` | Horizontal bar chart by project |
| `token-donut-chart.tsx` | Donut chart for token type breakdown |
| `project-token-table.tsx` | Aggregated token table by project |

**Reused existing components:**
- `stat-card.tsx` -- for new stat cards
- `detail-panel.tsx` -- potential use in replay as metadata sidebar

**New dependency:** `react-markdown` for rendering assistant message content with formatting (code blocks, lists, headers, etc).

---

## Routes

| Route | Component | Description |
|-------|-----------|-------------|
| `/` | TreemapPage | No change |
| `/projects` | ProjectsPage | Project list (expanded with token stats) |
| `/projects/:projectName` | ProjectSessionsPage | Session table for a project |
| `/projects/:projectName/:sessionFile` | ChatReplayPage | Full chat replay |
| `/tokens` | TokenDashboardPage | Global consumption dashboard |
| `/anatomy` | AnatomyPage | No change |
| `/config` | ConfigPage | No change |

### Sidebar (updated)

1. Disk Usage (treemap icon)
2. Projects (folder icon)
3. Token Usage (bar-chart icon) -- **new**
4. Anatomy (grid icon)
5. Config (settings icon)

### Cross-page Navigation

- Breadcrumb on sub-routes of Projects
- Token Dashboard project table links to `/projects/:projectName`
- Back button on chat replay header

---

## Data Source

All data comes from `.jsonl` files in `~/.claude/projects/`. Each line is a JSON object containing message data, token usage (`message.usage`), and optional cost (`costUSD`). The parsing logic is based on the existing `tools/analyze-claude-sessions.ps1` script, ported to TypeScript for the Electron main process.
