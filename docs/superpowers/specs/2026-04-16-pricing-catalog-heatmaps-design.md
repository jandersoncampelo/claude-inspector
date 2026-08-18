# Pricing Catalog & Heatmap Components — Design Spec

**Date:** 2026-04-16
**Branch:** feat/chat-history-token-dashboard
**Status:** Approved

## Overview

Two features integrated into the existing Token Dashboard:

1. **Pricing Catalog** — A TypeScript module that calculates estimated costs when `costUSD` is zero (subscription users), using Anthropic's per-model pricing rates.
2. **Heatmap Components** — Two switchable visualizations (Peak Hours grid + GitHub-style Calendar) showing usage patterns over time.

## Feature 1: Pricing Catalog

### New File: `apps/electron/src/services/pricing-catalog.ts`

#### Types

```typescript
export interface ModelPricing {
  input: number;      // USD per million tokens
  output: number;     // USD per million tokens
  cacheWrite: number; // USD per million tokens
  cacheRead: number;  // USD per million tokens
}

export type ModelFamily = 'opus' | 'sonnet' | 'haiku' | 'unknown';

export interface ModelInfo {
  displayName: string;
  family: ModelFamily;
}
```

#### Functions

**`getModelPricing(model: string | undefined): ModelPricing`**

Returns per-million-token pricing for a model identifier. Uses case-insensitive substring matching, ordered from most-specific version to generic family fallback.

Pricing table (current models only — no speculative future models):

| Model | Input | Output | Cache Write | Cache Read |
|---|---|---|---|---|
| Opus 4.5, 4.6 | $5 | $25 | $6.25 | $0.50 |
| Opus 4.0, 4.1 | $15 | $75 | $18.75 | $1.50 |
| Opus (generic) | $15 | $75 | $18.75 | $1.50 |
| Sonnet (all versions) | $3 | $15 | $3.75 | $0.30 |
| Haiku 4.0, 4.5 | $1 | $5 | $1.25 | $0.10 |
| Haiku 3.x | $0.25 | $1.25 | $0.30 | $0.03 |
| Unknown/fallback | $3 | $15 | $3.75 | $0.30 |

Match order:
1. Specific version (e.g., `opus-4-6`, `opus-4.6`)
2. Generic family (e.g., contains `opus`)
3. Fallback to Sonnet pricing

**`calculateCost(tokens: { inputTokens: number; outputTokens: number; cacheWriteTokens: number; cacheReadTokens: number }, model?: string): number`**

Calculates USD cost from token counts and model identifier.

Formula: `(inputTokens × input + outputTokens × output + cacheWriteTokens × cacheWrite + cacheReadTokens × cacheRead) / 1_000_000`

Returns result rounded to 4 decimal places.

**`getModelInfo(model: string | undefined): ModelInfo`**

Returns display name and family for UI badges/grouping. Uses same substring matching strategy as pricing lookup.

Examples:
- `'claude-opus-4-6'` → `{ displayName: 'Opus 4.6', family: 'opus' }`
- `'claude-sonnet-4-5'` → `{ displayName: 'Sonnet 4.5', family: 'sonnet' }`
- `undefined` → `{ displayName: 'Unknown', family: 'unknown' }`

### Integration in SessionParserService

#### Model Detection

Extract model from JSONL entries. The model string is found at `entry.message.model`. In `summarizeSession()` (streaming read), capture the first non-null `entry.message.model` encountered and store it as the session's model. In `getSessionDetail()`, same logic — first `entry.message.model` wins. The `model` field is then passed to `calculateCost()` for estimation.

#### Cost Estimation Logic

In `summarizeSession()` and `getSessionDetail()`:

```
For each JSONL entry:
  - Accumulate costUSD from entry.costUSD (when > 0) → real cost
  - Always accumulate token counts

After processing all entries:
  - If costUSD > 0 → use as-is, estimatedCostUSD = 0
  - If costUSD === 0 AND tokens > 0 → estimatedCostUSD = calculateCost(tokens, model)
```

This means a session is either fully real-cost OR fully estimated — no mixing within a single session. Subscription sessions report `costUSD: 0` for every entry consistently.

### Type Changes

#### Modified: `SessionSummary` (session-parser.ts + ipc.ts)

Add fields:
```typescript
estimatedCostUSD: number;  // calculated cost when costUSD is 0
model?: string;            // detected model for the session
```

#### Modified: `DailyEntry` (session-parser.ts + ipc.ts)

Add field:
```typescript
estimatedCostUSD: number;
```

#### Modified: `AnalyticsTotals` (session-parser.ts + ipc.ts)

Add field:
```typescript
estimatedCostUSD: number;
```

#### Modified: `ProjectEntry` (session-parser.ts + ipc.ts)

Add field:
```typescript
estimatedCostUSD: number;
```

## Feature 2: Heatmap Components

### Backend: Hourly Aggregation

#### New Type: `HourlyEntry`

```typescript
export interface HourlyEntry {
  date: string;            // YYYY-MM-DD
  hour: number;            // 0-23
  costUSD: number;
  estimatedCostUSD: number;
  sessions: number;
}
```

#### Modified: `AnalyticsResult`

Add field:
```typescript
hourly: HourlyEntry[];
```

#### Aggregation Logic

In `getTokenAnalytics()`, add an `hourlyMap` (keyed by `"YYYY-MM-DD|HH"`) alongside the existing `dailyMap`. Populated from `startedAt` timestamp of each session: extract date via `.slice(0, 10)` and hour via `new Date(startedAt).getHours()`.

### Frontend: IPC Types

#### Modified: `TokenAnalytics` (ipc.ts)

Add field matching backend:
```typescript
hourly: HourlyEntry[];
```

Add `HourlyEntry` interface to ipc.ts.

### Frontend: React Components

#### `HeatmapCard.tsx`

Container component with:
- Header with title ("Activity Heatmap")
- Segmented toggle control (Hours / Days) with animated slider
- Renders active subcomponent based on toggle state
- Props: `{ daily: DailyEntry[], hourly: HourlyEntry[] }`

Toggle implementation:
- `useState<'hours' | 'days'>('days')` — default to calendar view
- Slider uses CSS `transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1)`
- Active button: `bg-slate-700 text-white`
- Inactive button: `text-slate-400`

#### `HoursHeatmap.tsx`

Grid visualization: dates (Y-axis) × 24 hours (X-axis).

Props: `{ data: HourlyEntry[] }`

Layout:
- CSS Grid: `grid-template-columns: 90px repeat(24, 1fr)`
- Gap: 3px
- Header row with hour labels (0, 1, 2 ... 23)
- Data rows: date label + 24 cells
- Shows last 30 days that have data, sorted newest first
- Horizontal scroll if needed (`overflow-x: auto`)

Data preparation:
- Group `HourlyEntry[]` by date
- For each date, create array of 24 slots (fill missing hours with 0)
- Calculate max cost across all cells for intensity normalization

#### `CalendarHeatmap.tsx`

GitHub-style calendar grid: 7 rows (Mon-Sun) × ~16 weeks.

Props: `{ data: DailyEntry[] }`

Layout:
- CSS Grid: `grid-template-rows: repeat(7, 18px)`, `grid-auto-flow: column`
- Gap: 3px
- Cell size: 18px × 18px
- Day labels column (Mon, Wed, Fri) on the left
- Week/month labels on top
- "Today" cell gets a subtle cyan outline (`outline: 2px solid rgba(34, 211, 238, 0.5)`)

Data preparation:
- Calculate date range: 16 weeks back from today
- Build a map of `date → { costUSD + estimatedCostUSD, sessions }`
- Align to ISO weeks (Monday start)
- Empty cells (outside date range) are hidden with `visibility: hidden`

### Shared: Intensity Scale

Both heatmaps use the same intensity function:

```typescript
function getIntensityLevel(cost: number, maxCost: number): 0 | 1 | 2 | 3 | 4 {
  if (cost === 0 || maxCost === 0) return 0;
  const ratio = cost / maxCost;
  if (ratio <= 0.2) return 1;
  if (ratio <= 0.4) return 2;
  if (ratio <= 0.65) return 3;
  return 4;
}
```

Color mapping (inline styles with gradients for dark theme):

| Level | Background |
|---|---|
| 0 | `rgba(30, 41, 59, 0.25)` — slate-800 transparent |
| 1 | `rgba(34, 211, 238, 0.2)` — cyan low |
| 2 | `rgba(34, 211, 238, 0.4) → rgba(96, 165, 250, 0.55)` — cyan-blue gradient |
| 3 | `rgba(251, 191, 36, 0.55) → rgba(249, 158, 11, 0.7)` — amber gradient |
| 4 | `rgba(251, 113, 133, 0.7) → rgba(244, 63, 94, 0.85)` — rose gradient |

### Shared: Tooltip

Implemented with React state (`useState` for hovered cell data + position).

Tooltip container:
- Position: fixed, offset 14px right and 12px above cursor
- Clamped to viewport bounds
- Style: `bg-slate-800 border border-slate-700 rounded-lg shadow-xl p-3 text-xs`
- Shows on `onMouseEnter`, hides on `onMouseLeave`

Tooltip content — Hours view:
```
Monday, Apr 14
14:00 — 15:00
$2.34 (+ ~$1.20 est.)
3 sessions
```

Tooltip content — Days view:
```
Monday, Apr 14
$5.67 (+ ~$2.10 est.)
8 sessions
```

Estimated cost line only shown when `estimatedCostUSD > 0`.

## UI Integration: Token Dashboard

### Layout Change

New section inserted between Line Chart and the 2-column grid:

```
Header + Period Selector
Stat Cards (4 cols)
Line Chart (existing)
Activity Heatmap (NEW — full width, bg-slate-900 rounded-lg p-4)
Bar Chart | Donut Chart (existing)
Projects Table (existing)
```

### Stat Card Updates

The "Cost (USD)" stat card shows combined cost:
- Main value: `${ (costUSD + estimatedCostUSD).toFixed(4) }`
- If `estimatedCostUSD > 0`, subtitle below: `~$${estimatedCostUSD.toFixed(2)} estimated` in `text-slate-500 italic text-xs`

### Projects Table Updates

The "Cost" column shows total `(costUSD + estimatedCostUSD)`.
- If project has `estimatedCostUSD > 0`, append `*` after value
- Table footer or header note: `* Includes estimated costs for subscription sessions`

## Files Changed (Summary)

### New Files
- `apps/electron/src/services/pricing-catalog.ts`
- `apps/claude-inspector/src/components/heatmap-card.tsx`
- `apps/claude-inspector/src/components/hours-heatmap.tsx`
- `apps/claude-inspector/src/components/calendar-heatmap.tsx`

### Modified Files
- `apps/electron/src/services/session-parser.ts` — model detection, estimated cost calculation, hourly aggregation
- `apps/claude-inspector/src/types/ipc.ts` — new types + fields
- `apps/claude-inspector/src/pages/token-dashboard-page.tsx` — heatmap section, estimated cost indicators
- `apps/electron/src/ipc/handlers.ts` — no changes needed (existing channel passes through)
- `apps/electron/src/ipc/channels.ts` — no changes needed

## Out of Scope

- Multi-source collectors (Cursor, Windsurf, etc.) — separate future work
- Export/Import functionality
- Monthly projections
- Pricing reference page in the UI
- Speculative future model pricing (5.x, 6.x)
