# Pricing Catalog & Heatmap Components — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add cost estimation for subscription users and activity heatmaps to the Token Dashboard.

**Architecture:** New `pricing-catalog.ts` service calculates costs when JSONL `costUSD` is zero. `SessionParserService` uses it to populate `estimatedCostUSD` and `model` fields. New hourly aggregation feeds heatmap components. Three new React components (HeatmapCard, HoursHeatmap, CalendarHeatmap) render in the existing Token Dashboard page.

**Tech Stack:** TypeScript, React 19, CSS Grid, Electron IPC (existing patterns)

**Spec:** `docs/superpowers/specs/2026-04-16-pricing-catalog-heatmaps-design.md`

---

## File Structure

### New Files
| File | Responsibility |
|---|---|
| `apps/electron/src/services/pricing-catalog.ts` | Model pricing table, cost calculation, model info |
| `apps/claude-inspector/src/components/heatmap-card.tsx` | Container with toggle Hours/Days, renders subcomponent |
| `apps/claude-inspector/src/components/hours-heatmap.tsx` | CSS Grid 24h × days with intensity coloring |
| `apps/claude-inspector/src/components/calendar-heatmap.tsx` | GitHub-style calendar grid with intensity coloring |

### Modified Files
| File | Change |
|---|---|
| `apps/claude-inspector/src/types/ipc.ts` | Add `HourlyEntry`, `estimatedCostUSD` to existing types |
| `apps/electron/src/services/session-parser.ts` | Model detection, estimated cost, hourly aggregation |
| `apps/claude-inspector/src/pages/token-dashboard-page.tsx` | Add heatmap section, estimated cost indicators |
| `apps/claude-inspector/src/components/stat-card.tsx` | Add optional subtitle prop |

---

## Task 1: Pricing Catalog Service

**Files:**
- Create: `apps/electron/src/services/pricing-catalog.ts`

- [ ] **Step 1: Create pricing-catalog.ts with types and pricing table**

```typescript
// apps/electron/src/services/pricing-catalog.ts

export interface ModelPricing {
  input: number;
  output: number;
  cacheWrite: number;
  cacheRead: number;
}

export type ModelFamily = 'opus' | 'sonnet' | 'haiku' | 'unknown';

export interface ModelInfo {
  displayName: string;
  family: ModelFamily;
}

/**
 * Returns per-million-token pricing for a model identifier.
 * Uses case-insensitive substring matching, most-specific first.
 * Falls back to Sonnet pricing for unknown models.
 */
export function getModelPricing(model: string | undefined): ModelPricing {
  if (!model) return { input: 3, output: 15, cacheWrite: 3.75, cacheRead: 0.30 };
  const m = model.toLowerCase();

  // Opus 4.5, 4.6 (cheaper new Opus)
  if (m.includes('opus-4-6') || m.includes('opus-4.6') || m.includes('opus-4-5') || m.includes('opus-4.5'))
    return { input: 5, output: 25, cacheWrite: 6.25, cacheRead: 0.50 };

  // Opus 4.0, 4.1 (expensive older Opus)
  if (m.includes('opus-4-1') || m.includes('opus-4.1') || m.includes('opus-4-0') || m.includes('opus-4.0'))
    return { input: 15, output: 75, cacheWrite: 18.75, cacheRead: 1.50 };

  // Generic Opus fallback (assume expensive)
  if (m.includes('opus'))
    return { input: 15, output: 75, cacheWrite: 18.75, cacheRead: 1.50 };

  // Sonnet (all versions share pricing)
  if (m.includes('sonnet'))
    return { input: 3, output: 15, cacheWrite: 3.75, cacheRead: 0.30 };

  // Haiku 4.0, 4.5 (newer, more expensive)
  if (m.includes('haiku-4-5') || m.includes('haiku-4.5') || m.includes('haiku-4-0') || m.includes('haiku-4.0'))
    return { input: 1, output: 5, cacheWrite: 1.25, cacheRead: 0.10 };

  // Haiku 3.x (older, cheaper)
  if (m.includes('haiku'))
    return { input: 0.25, output: 1.25, cacheWrite: 0.30, cacheRead: 0.03 };

  // Unknown model → Sonnet pricing
  return { input: 3, output: 15, cacheWrite: 3.75, cacheRead: 0.30 };
}

/**
 * Calculates USD cost from token counts and model identifier.
 * Returns result rounded to 4 decimal places.
 */
export function calculateCost(
  tokens: {
    inputTokens: number;
    outputTokens: number;
    cacheWriteTokens: number;
    cacheReadTokens: number;
  },
  model?: string
): number {
  const pricing = getModelPricing(model);
  const cost =
    (tokens.inputTokens * pricing.input +
      tokens.outputTokens * pricing.output +
      tokens.cacheWriteTokens * pricing.cacheWrite +
      tokens.cacheReadTokens * pricing.cacheRead) /
    1_000_000;
  return Math.round(cost * 10000) / 10000;
}

/**
 * Returns display name and family for a model identifier.
 */
export function getModelInfo(model: string | undefined): ModelInfo {
  if (!model) return { displayName: 'Unknown', family: 'unknown' };
  const m = model.toLowerCase();

  // Opus versions
  if (m.includes('opus-4-6') || m.includes('opus-4.6')) return { displayName: 'Opus 4.6', family: 'opus' };
  if (m.includes('opus-4-5') || m.includes('opus-4.5')) return { displayName: 'Opus 4.5', family: 'opus' };
  if (m.includes('opus-4-1') || m.includes('opus-4.1')) return { displayName: 'Opus 4.1', family: 'opus' };
  if (m.includes('opus-4-0') || m.includes('opus-4.0')) return { displayName: 'Opus 4.0', family: 'opus' };

  // Sonnet versions
  if (m.includes('sonnet-4-6') || m.includes('sonnet-4.6')) return { displayName: 'Sonnet 4.6', family: 'sonnet' };
  if (m.includes('sonnet-4-5') || m.includes('sonnet-4.5')) return { displayName: 'Sonnet 4.5', family: 'sonnet' };
  if (m.includes('sonnet-4-0') || m.includes('sonnet-4.0') || m.includes('sonnet-4-20')) return { displayName: 'Sonnet 4', family: 'sonnet' };
  if (m.includes('sonnet-3-7') || m.includes('sonnet-3.7')) return { displayName: 'Sonnet 3.7', family: 'sonnet' };
  if (m.includes('sonnet-3-5') || m.includes('sonnet-3.5')) return { displayName: 'Sonnet 3.5', family: 'sonnet' };

  // Haiku versions
  if (m.includes('haiku-4-5') || m.includes('haiku-4.5')) return { displayName: 'Haiku 4.5', family: 'haiku' };
  if (m.includes('haiku-4-0') || m.includes('haiku-4.0')) return { displayName: 'Haiku 4', family: 'haiku' };
  if (m.includes('haiku-3-5') || m.includes('haiku-3.5')) return { displayName: 'Haiku 3.5', family: 'haiku' };

  // Legacy Claude 3 naming (model string format: claude-3-opus, claude-3-5-sonnet, etc.)
  if (m.includes('3-opus') || m.includes('3.5-opus')) return { displayName: 'Opus 3', family: 'opus' };
  if (m.includes('3-7-sonnet') || m.includes('3.7-sonnet')) return { displayName: 'Sonnet 3.7', family: 'sonnet' };
  if (m.includes('3-5-sonnet') || m.includes('3.5-sonnet')) return { displayName: 'Sonnet 3.5', family: 'sonnet' };
  if (m.includes('3-5-haiku') || m.includes('3.5-haiku')) return { displayName: 'Haiku 3.5', family: 'haiku' };

  // Generic family fallbacks
  if (m.includes('opus')) return { displayName: 'Opus', family: 'opus' };
  if (m.includes('sonnet')) return { displayName: 'Sonnet', family: 'sonnet' };
  if (m.includes('haiku')) return { displayName: 'Haiku', family: 'haiku' };

  return { displayName: model, family: 'unknown' };
}
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx nx build electron 2>&1 | head -20`
Expected: No errors in pricing-catalog.ts

- [ ] **Step 3: Commit**

```bash
git add apps/electron/src/services/pricing-catalog.ts
git commit -m "feat: add pricing catalog service with model pricing, cost calculation, and model info"
```

---

## Task 2: Update IPC Types

**Files:**
- Modify: `apps/claude-inspector/src/types/ipc.ts`

- [ ] **Step 1: Add HourlyEntry interface**

After the `TokenDailyEntry` interface (line 116), add:

```typescript
export interface HourlyEntry {
  date: string;
  hour: number;
  costUSD: number;
  estimatedCostUSD: number;
  sessions: number;
}
```

- [ ] **Step 2: Add estimatedCostUSD to TokenAnalyticsTotals**

Add `estimatedCostUSD: number;` after the `costUSD` field in `TokenAnalyticsTotals` (line 104).

- [ ] **Step 3: Add estimatedCostUSD to TokenDailyEntry**

Add `estimatedCostUSD: number;` after the `costUSD` field in `TokenDailyEntry` (line 114).

- [ ] **Step 4: Add estimatedCostUSD to TokenByProject**

Add `estimatedCostUSD: number;` after the `costUSD` field in `TokenByProject` (line 122).

- [ ] **Step 5: Add hourly field to TokenAnalytics**

Add `hourly: HourlyEntry[];` to `TokenAnalytics` (after `byProject` on line 129).

- [ ] **Step 6: Add estimatedCostUSD and model to SessionSummary**

Add to the `SessionSummary` interface (after `costUSD` on line 75):

```typescript
estimatedCostUSD: number;
model?: string;
```

- [ ] **Step 7: Commit**

```bash
git add apps/claude-inspector/src/types/ipc.ts
git commit -m "feat: add HourlyEntry type, estimatedCostUSD and model fields to analytics types"
```

---

## Task 3: Integrate Pricing Catalog into SessionParser

**Files:**
- Modify: `apps/electron/src/services/session-parser.ts`

- [ ] **Step 1: Add import and update backend interfaces**

At the top of `session-parser.ts`, add the import after the existing imports (line 4):

```typescript
import { calculateCost } from './pricing-catalog.js';
```

Add `estimatedCostUSD: number;` and `model?: string;` to the `SessionSummary` interface (after `costUSD` on line 41).

Add `estimatedCostUSD: number;` to `AnalyticsTotals` (after `costUSD` on line 59).

Add `estimatedCostUSD: number;` to `DailyEntry` (after `costUSD` on line 69).

Add `estimatedCostUSD: number;` to `ProjectEntry` (after `costUSD` on line 77).

Add the `HourlyEntry` interface after `ProjectEntry`:

```typescript
export interface HourlyEntry {
  date: string;
  hour: number;
  costUSD: number;
  estimatedCostUSD: number;
  sessions: number;
}
```

Add `hourly: HourlyEntry[];` to `AnalyticsResult` (after `byProject` on line 84).

- [ ] **Step 2: Update summarizeSession to detect model and calculate estimated cost**

In the `summarizeSession` method, add a `model` variable alongside the existing variables (after line 525 `let hasPlan = false;`):

```typescript
let model: string | undefined;
```

Inside the `for await` loop, after the line `if (!hasPlan) { hasPlan = this.detectPlanMode(entry); }` (line 563), add model detection:

```typescript
        if (!model && entry.message?.model) {
          model = entry.message.model;
        }
```

In the return block (starting at line 576), replace the return statement with:

```typescript
    const hasRealCost = costUSD > 0;
    const estimatedCostUSD = !hasRealCost && messageCount > 0
      ? calculateCost({ inputTokens, outputTokens, cacheWriteTokens, cacheReadTokens }, model)
      : 0;

    return {
      sessionFile: path.basename(filePath),
      inputTokens,
      outputTokens,
      cacheReadTokens,
      cacheWriteTokens,
      costUSD: Math.round(costUSD * 10000) / 10000,
      estimatedCostUSD,
      durationMinutes: Math.round(durationMinutes * 10) / 10,
      messageCount,
      hasPlan,
      model,
      subagents: [],
      startedAt: firstTs,
      endedAt: lastTs,
    };
```

- [ ] **Step 3: Update getTokenAnalytics to propagate estimatedCostUSD and aggregate hourly data**

In the `getTokenAnalytics` method, add `estimatedCostUSD: 0` to the `totals` initializer (after `costUSD: 0` on line 224).

Add an `hourlyMap` declaration after `projectMap` (around line 229):

```typescript
    const hourlyMap = new Map<string, HourlyEntry>();
```

Add `estimatedCostUSD: 0` to the `projectEntry` initializer (after `costUSD: 0` around line 244).

Inside the `for (const jsonlFile of jsonlFiles)` loop, after `totals.costUSD += summary.costUSD;` (line 261), add:

```typescript
          totals.estimatedCostUSD += summary.estimatedCostUSD;
```

After `projectEntry.costUSD += summary.costUSD;` (line 267), add:

```typescript
          projectEntry.estimatedCostUSD += summary.estimatedCostUSD;
```

Inside the daily aggregation block (after `dailyMap.set(date, daily);` on line 283), ensure the `daily` initializer includes `estimatedCostUSD: 0`. Replace the daily initializer:

```typescript
              daily = {
                date,
                inputTokens: 0,
                outputTokens: 0,
                cacheReadTokens: 0,
                costUSD: 0,
                estimatedCostUSD: 0,
                sessions: 0,
              };
```

After `daily.costUSD += summary.costUSD;` (line 288), add:

```typescript
            daily.estimatedCostUSD += summary.estimatedCostUSD;
```

Still inside the `if (summary.startedAt)` block, after the daily aggregation, add hourly aggregation:

```typescript
            // Hourly aggregation
            const hour = new Date(summary.startedAt).getHours();
            const hourlyKey = `${date}|${hour}`;
            let hourly = hourlyMap.get(hourlyKey);
            if (!hourly) {
              hourly = { date, hour, costUSD: 0, estimatedCostUSD: 0, sessions: 0 };
              hourlyMap.set(hourlyKey, hourly);
            }
            hourly.costUSD += summary.costUSD;
            hourly.estimatedCostUSD += summary.estimatedCostUSD;
            hourly.sessions++;
```

After the `totals.costUSD = Math.round(...)` line (line 294), add:

```typescript
    totals.estimatedCostUSD = Math.round(totals.estimatedCostUSD * 10000) / 10000;
```

In the return statement (line 303), add the `hourly` field:

```typescript
    const hourly = Array.from(hourlyMap.values()).sort((a, b) =>
      a.date === b.date ? a.hour - b.hour : a.date.localeCompare(b.date)
    );

    return { totals, daily, byProject, hourly };
```

- [ ] **Step 4: Update emptyAnalytics to include new fields**

In `emptyAnalytics()`, add `estimatedCostUSD: 0` to the `totals` object and add `hourly: []` to the return:

```typescript
  private emptyAnalytics(): AnalyticsResult {
    return {
      totals: {
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        costUSD: 0,
        estimatedCostUSD: 0,
        sessions: 0,
        messages: 0,
      },
      daily: [],
      byProject: [],
      hourly: [],
    };
  }
```

- [ ] **Step 5: Update getSessionDetail to detect model and calculate estimated cost**

In the `getSessionDetail` method, add a `model` variable after `let hasPlan = false;` (line 130):

```typescript
    let model: string | undefined;
```

Inside the `for (const entry of allLines)` loop, after `if (!hasPlan) { hasPlan = this.detectPlanMode(entry); }` (line 174), add:

```typescript
      if (!model && entry.message?.model) {
        model = entry.message.model;
      }
```

In the return block's `summary` object (starting line 184), add the estimated cost and model fields after `costUSD`:

```typescript
        costUSD: Math.round(costUSD * 10000) / 10000,
        estimatedCostUSD: costUSD > 0 ? 0 : calculateCost(
          { inputTokens, outputTokens, cacheWriteTokens, cacheReadTokens }, model
        ),
        model,
```

- [ ] **Step 6: Verify build**

Run: `npx nx build electron 2>&1 | head -30`
Expected: Build succeeds with no type errors.

- [ ] **Step 7: Commit**

```bash
git add apps/electron/src/services/session-parser.ts
git commit -m "feat: integrate pricing catalog into session parser for estimated costs and hourly aggregation"
```

---

## Task 4: StatCard Subtitle Support

**Files:**
- Modify: `apps/claude-inspector/src/components/stat-card.tsx`

- [ ] **Step 1: Add optional subtitle prop**

Replace the entire file content:

```typescript
interface StatCardProps {
  label: string;
  value: string | number;
  color: string;
  subtitle?: string;
}

export function StatCard({ label, value, color, subtitle }: StatCardProps) {
  return (
    <div className="bg-slate-900 rounded-lg p-4 text-center">
      <div className={`text-2xl font-bold ${color}`}>{value}</div>
      {subtitle && (
        <div className="text-xs text-slate-500 italic mt-0.5">{subtitle}</div>
      )}
      <div className="text-xs text-slate-500 mt-1">{label}</div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add apps/claude-inspector/src/components/stat-card.tsx
git commit -m "feat: add optional subtitle prop to StatCard component"
```

---

## Task 5: Hours Heatmap Component

**Files:**
- Create: `apps/claude-inspector/src/components/hours-heatmap.tsx`

- [ ] **Step 1: Create HoursHeatmap component**

```tsx
// apps/claude-inspector/src/components/hours-heatmap.tsx

import { useState, useCallback } from 'react';
import type { HourlyEntry } from '../types/ipc';

interface HoursHeatmapProps {
  data: HourlyEntry[];
}

interface TooltipData {
  date: string;
  hour: number;
  cost: number;
  estimated: number;
  sessions: number;
  x: number;
  y: number;
}

const HOUR_LABELS = Array.from({ length: 24 }, (_, i) => String(i));

const LEVEL_STYLES: Record<number, React.CSSProperties> = {
  0: { background: 'rgba(30, 41, 59, 0.25)', border: '1px solid rgba(30, 41, 59, 0.15)' },
  1: { background: 'linear-gradient(135deg, rgba(34, 211, 238, 0.15), rgba(34, 211, 238, 0.25))', border: '1px solid rgba(34, 211, 238, 0.08)' },
  2: { background: 'linear-gradient(135deg, rgba(34, 211, 238, 0.4), rgba(96, 165, 250, 0.55))', border: '1px solid rgba(34, 211, 238, 0.12)' },
  3: { background: 'linear-gradient(135deg, rgba(251, 191, 36, 0.55), rgba(249, 158, 11, 0.7))', border: '1px solid rgba(251, 191, 36, 0.15)' },
  4: { background: 'linear-gradient(135deg, rgba(251, 113, 133, 0.7), rgba(244, 63, 94, 0.85))', border: '1px solid rgba(251, 113, 133, 0.2)' },
};

function getLevel(cost: number, maxCost: number): number {
  if (cost === 0 || maxCost === 0) return 0;
  const ratio = cost / maxCost;
  if (ratio <= 0.2) return 1;
  if (ratio <= 0.4) return 2;
  if (ratio <= 0.65) return 3;
  return 4;
}

function formatDate(dateStr: string): string {
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

export function HoursHeatmap({ data }: HoursHeatmapProps) {
  const [tooltip, setTooltip] = useState<TooltipData | null>(null);

  // Group by date, take last 30 dates with data
  const byDate = new Map<string, Map<number, { cost: number; estimated: number; sessions: number }>>();
  for (const entry of data) {
    if (!byDate.has(entry.date)) byDate.set(entry.date, new Map());
    const hourMap = byDate.get(entry.date)!;
    const existing = hourMap.get(entry.hour) ?? { cost: 0, estimated: 0, sessions: 0 };
    existing.cost += entry.costUSD;
    existing.estimated += entry.estimatedCostUSD;
    existing.sessions += entry.sessions;
    hourMap.set(entry.hour, existing);
  }

  const dates = Array.from(byDate.keys())
    .sort((a, b) => b.localeCompare(a))
    .slice(0, 30);

  if (dates.length === 0) {
    return <p className="text-slate-500 text-sm text-center py-8">No hourly data available.</p>;
  }

  // Find max cost for intensity normalization
  let maxCost = 0;
  for (const [, hourMap] of byDate) {
    for (const [, val] of hourMap) {
      const total = val.cost + val.estimated;
      if (total > maxCost) maxCost = total;
    }
  }

  const handleMouseEnter = useCallback((e: React.MouseEvent, date: string, hour: number, cost: number, estimated: number, sessions: number) => {
    setTooltip({ date, hour, cost, estimated, sessions, x: e.clientX, y: e.clientY });
  }, []);

  const handleMouseLeave = useCallback(() => setTooltip(null), []);

  return (
    <div className="relative">
      <div className="overflow-x-auto">
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '90px repeat(24, 1fr)',
            gap: '3px',
            minWidth: '600px',
          }}
        >
          {/* Header row */}
          <div />
          {HOUR_LABELS.map((h) => (
            <div key={h} className="text-center text-[10px] text-slate-500">{h}</div>
          ))}

          {/* Data rows */}
          {dates.map((date) => {
            const hourMap = byDate.get(date)!;
            return (
              <div key={date} style={{ display: 'contents' }}>
                <div className="text-xs text-slate-400 flex items-center pr-2 truncate">
                  {formatDate(date)}
                </div>
                {Array.from({ length: 24 }, (_, hour) => {
                  const val = hourMap.get(hour) ?? { cost: 0, estimated: 0, sessions: 0 };
                  const totalCost = val.cost + val.estimated;
                  const level = getLevel(totalCost, maxCost);
                  return (
                    <div
                      key={hour}
                      style={{
                        ...LEVEL_STYLES[level],
                        height: '22px',
                        borderRadius: '3px',
                        cursor: val.sessions > 0 ? 'pointer' : 'default',
                        transition: 'transform 0.15s ease',
                      }}
                      onMouseEnter={(e) => handleMouseEnter(e, date, hour, val.cost, val.estimated, val.sessions)}
                      onMouseLeave={handleMouseLeave}
                    />
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>

      {/* Tooltip */}
      {tooltip && (
        <div
          style={{
            position: 'fixed',
            left: Math.min(tooltip.x + 14, window.innerWidth - 200),
            top: Math.min(tooltip.y - 12, window.innerHeight - 100),
            zIndex: 50,
          }}
          className="bg-slate-800 border border-slate-700 rounded-lg shadow-xl p-3 text-xs pointer-events-none"
        >
          <div className="text-slate-200 font-medium">{formatDate(tooltip.date)}</div>
          <div className="text-slate-400">{`${tooltip.hour}:00 — ${tooltip.hour + 1}:00`}</div>
          <div className="text-amber-400 font-mono mt-1">
            ${(tooltip.cost + tooltip.estimated).toFixed(4)}
            {tooltip.estimated > 0 && (
              <span className="text-slate-500 italic ml-1">(~${tooltip.estimated.toFixed(2)} est.)</span>
            )}
          </div>
          <div className="text-slate-400">{tooltip.sessions} session{tooltip.sessions !== 1 ? 's' : ''}</div>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add apps/claude-inspector/src/components/hours-heatmap.tsx
git commit -m "feat: add HoursHeatmap component with 24h grid and intensity coloring"
```

---

## Task 6: Calendar Heatmap Component

**Files:**
- Create: `apps/claude-inspector/src/components/calendar-heatmap.tsx`

- [ ] **Step 1: Create CalendarHeatmap component**

```tsx
// apps/claude-inspector/src/components/calendar-heatmap.tsx

import { useState, useCallback, useMemo } from 'react';
import type { TokenDailyEntry } from '../types/ipc';

interface CalendarHeatmapProps {
  data: TokenDailyEntry[];
}

interface TooltipData {
  date: string;
  cost: number;
  estimated: number;
  sessions: number;
  x: number;
  y: number;
}

const DAY_LABELS = ['Mon', '', 'Wed', '', 'Fri', '', 'Sun'];

const LEVEL_STYLES: Record<number, React.CSSProperties> = {
  0: { background: 'rgba(30, 41, 59, 0.25)', border: '1px solid rgba(30, 41, 59, 0.15)' },
  1: { background: 'linear-gradient(135deg, rgba(34, 211, 238, 0.15), rgba(34, 211, 238, 0.25))', border: '1px solid rgba(34, 211, 238, 0.08)' },
  2: { background: 'linear-gradient(135deg, rgba(34, 211, 238, 0.4), rgba(96, 165, 250, 0.55))', border: '1px solid rgba(34, 211, 238, 0.12)' },
  3: { background: 'linear-gradient(135deg, rgba(251, 191, 36, 0.55), rgba(249, 158, 11, 0.7))', border: '1px solid rgba(251, 191, 36, 0.15)' },
  4: { background: 'linear-gradient(135deg, rgba(251, 113, 133, 0.7), rgba(244, 63, 94, 0.85))', border: '1px solid rgba(251, 113, 133, 0.2)' },
};

function getLevel(cost: number, maxCost: number): number {
  if (cost === 0 || maxCost === 0) return 0;
  const ratio = cost / maxCost;
  if (ratio <= 0.2) return 1;
  if (ratio <= 0.4) return 2;
  if (ratio <= 0.65) return 3;
  return 4;
}

function formatDate(dateStr: string): string {
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
}

function formatMonthLabel(dateStr: string): string {
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('en-US', { month: 'short' });
}

/** Get ISO day of week: Mon=0, Tue=1, ..., Sun=6 */
function isoDayOfWeek(date: Date): number {
  return (date.getDay() + 6) % 7;
}

interface WeekColumn {
  dates: (string | null)[]; // 7 slots, null = empty
  monthLabel?: string;
}

function buildCalendarGrid(numWeeks: number): WeekColumn[] {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayIsoDay = isoDayOfWeek(today);

  // End of current week (Sunday)
  const endDate = new Date(today);
  endDate.setDate(endDate.getDate() + (6 - todayIsoDay));

  // Start of grid
  const startDate = new Date(endDate);
  startDate.setDate(startDate.getDate() - (numWeeks * 7 - 1));

  const weeks: WeekColumn[] = [];
  const cursor = new Date(startDate);
  let lastMonth = -1;

  for (let w = 0; w < numWeeks; w++) {
    const week: WeekColumn = { dates: [] };

    for (let d = 0; d < 7; d++) {
      if (cursor > today) {
        week.dates.push(null);
      } else {
        const dateStr = cursor.toISOString().slice(0, 10);
        week.dates.push(dateStr);

        // Track month transitions for labels
        if (cursor.getMonth() !== lastMonth && d === 0) {
          week.monthLabel = formatMonthLabel(dateStr);
          lastMonth = cursor.getMonth();
        }
      }
      cursor.setDate(cursor.getDate() + 1);
    }
    weeks.push(week);
  }

  return weeks;
}

export function CalendarHeatmap({ data }: CalendarHeatmapProps) {
  const [tooltip, setTooltip] = useState<TooltipData | null>(null);

  // Build date → data lookup
  const dataMap = useMemo(() => {
    const m = new Map<string, { cost: number; estimated: number; sessions: number }>();
    for (const entry of data) {
      const existing = m.get(entry.date) ?? { cost: 0, estimated: 0, sessions: 0 };
      existing.cost += entry.costUSD;
      existing.estimated += entry.estimatedCostUSD;
      existing.sessions += entry.sessions;
      m.set(entry.date, existing);
    }
    return m;
  }, [data]);

  const weeks = useMemo(() => buildCalendarGrid(16), []);

  const todayStr = new Date().toISOString().slice(0, 10);

  // Find max cost for intensity normalization
  let maxCost = 0;
  for (const [, val] of dataMap) {
    const total = val.cost + val.estimated;
    if (total > maxCost) maxCost = total;
  }

  const handleMouseEnter = useCallback(
    (e: React.MouseEvent, dateStr: string) => {
      const val = dataMap.get(dateStr) ?? { cost: 0, estimated: 0, sessions: 0 };
      setTooltip({ date: dateStr, cost: val.cost, estimated: val.estimated, sessions: val.sessions, x: e.clientX, y: e.clientY });
    },
    [dataMap]
  );

  const handleMouseLeave = useCallback(() => setTooltip(null), []);

  if (data.length === 0) {
    return <p className="text-slate-500 text-sm text-center py-8">No daily data available.</p>;
  }

  return (
    <div className="relative">
      {/* Month labels */}
      <div style={{ display: 'flex', marginLeft: '32px', marginBottom: '4px', gap: '3px' }}>
        {weeks.map((week, i) => (
          <div key={i} style={{ width: '18px', flexShrink: 0 }} className="text-[10px] text-slate-500">
            {week.monthLabel ?? ''}
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', gap: '0px' }}>
        {/* Day labels */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', marginRight: '4px', width: '28px' }}>
          {DAY_LABELS.map((label, i) => (
            <div key={i} style={{ height: '18px' }} className="text-[10px] text-slate-500 flex items-center">
              {label}
            </div>
          ))}
        </div>

        {/* Grid */}
        <div style={{ display: 'flex', gap: '3px' }}>
          {weeks.map((week, wi) => (
            <div key={wi} style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
              {week.dates.map((dateStr, di) => {
                if (!dateStr) {
                  return <div key={di} style={{ width: '18px', height: '18px', visibility: 'hidden' }} />;
                }

                const val = dataMap.get(dateStr) ?? { cost: 0, estimated: 0, sessions: 0 };
                const totalCost = val.cost + val.estimated;
                const level = getLevel(totalCost, maxCost);
                const isToday = dateStr === todayStr;

                return (
                  <div
                    key={di}
                    style={{
                      ...LEVEL_STYLES[level],
                      width: '18px',
                      height: '18px',
                      borderRadius: '3px',
                      cursor: 'pointer',
                      transition: 'transform 0.15s ease',
                      ...(isToday ? { outline: '2px solid rgba(34, 211, 238, 0.5)', outlineOffset: '1px' } : {}),
                    }}
                    onMouseEnter={(e) => handleMouseEnter(e, dateStr)}
                    onMouseLeave={handleMouseLeave}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {/* Legend */}
      <div className="flex items-center gap-2 mt-3 justify-end">
        <span className="text-[10px] text-slate-500">Less</span>
        {[0, 1, 2, 3, 4].map((level) => (
          <div key={level} style={{ ...LEVEL_STYLES[level], width: '14px', height: '14px', borderRadius: '3px' }} />
        ))}
        <span className="text-[10px] text-slate-500">More</span>
      </div>

      {/* Tooltip */}
      {tooltip && (
        <div
          style={{
            position: 'fixed',
            left: Math.min(tooltip.x + 14, window.innerWidth - 200),
            top: Math.min(tooltip.y - 12, window.innerHeight - 100),
            zIndex: 50,
          }}
          className="bg-slate-800 border border-slate-700 rounded-lg shadow-xl p-3 text-xs pointer-events-none"
        >
          <div className="text-slate-200 font-medium">{formatDate(tooltip.date)}</div>
          <div className="text-amber-400 font-mono mt-1">
            ${(tooltip.cost + tooltip.estimated).toFixed(4)}
            {tooltip.estimated > 0 && (
              <span className="text-slate-500 italic ml-1">(~${tooltip.estimated.toFixed(2)} est.)</span>
            )}
          </div>
          <div className="text-slate-400">{tooltip.sessions} session{tooltip.sessions !== 1 ? 's' : ''}</div>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add apps/claude-inspector/src/components/calendar-heatmap.tsx
git commit -m "feat: add CalendarHeatmap component with GitHub-style 16-week grid"
```

---

## Task 7: Heatmap Card Container

**Files:**
- Create: `apps/claude-inspector/src/components/heatmap-card.tsx`

- [ ] **Step 1: Create HeatmapCard with toggle**

```tsx
// apps/claude-inspector/src/components/heatmap-card.tsx

import { useState } from 'react';
import { HoursHeatmap } from './hours-heatmap';
import { CalendarHeatmap } from './calendar-heatmap';
import type { TokenDailyEntry, HourlyEntry } from '../types/ipc';

interface HeatmapCardProps {
  daily: TokenDailyEntry[];
  hourly: HourlyEntry[];
}

export function HeatmapCard({ daily, hourly }: HeatmapCardProps) {
  const [view, setView] = useState<'days' | 'hours'>('days');

  return (
    <div className="bg-slate-900 rounded-lg p-4">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-sm font-semibold text-white">Activity Heatmap</h2>

        {/* Segmented toggle */}
        <div className="relative flex bg-slate-800 rounded-md p-0.5">
          {/* Animated slider */}
          <div
            className="absolute top-0.5 bottom-0.5 rounded bg-slate-700"
            style={{
              width: 'calc(50% - 2px)',
              transform: view === 'days' ? 'translateX(0)' : 'translateX(100%)',
              transition: 'transform 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
            }}
          />
          <button
            onClick={() => setView('days')}
            className={`relative z-10 px-3 py-1 text-xs rounded transition-colors ${
              view === 'days' ? 'text-white' : 'text-slate-400'
            }`}
          >
            Days
          </button>
          <button
            onClick={() => setView('hours')}
            className={`relative z-10 px-3 py-1 text-xs rounded transition-colors ${
              view === 'hours' ? 'text-white' : 'text-slate-400'
            }`}
          >
            Hours
          </button>
        </div>
      </div>

      {view === 'days' ? (
        <CalendarHeatmap data={daily} />
      ) : (
        <HoursHeatmap data={hourly} />
      )}
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add apps/claude-inspector/src/components/heatmap-card.tsx
git commit -m "feat: add HeatmapCard container with animated Days/Hours toggle"
```

---

## Task 8: Wire Everything into Token Dashboard

**Files:**
- Modify: `apps/claude-inspector/src/pages/token-dashboard-page.tsx`

- [ ] **Step 1: Update imports**

Add to the imports at the top of `token-dashboard-page.tsx`:

```typescript
import { HeatmapCard } from '../components/heatmap-card';
```

- [ ] **Step 2: Update the Cost stat card to show estimated cost subtitle**

Replace the Cost stat card (lines 58-61):

```tsx
        <StatCard
          label="Cost (USD)"
          value={`$${(analytics.totals.costUSD + analytics.totals.estimatedCostUSD).toFixed(4)}`}
          color="text-amber-500"
          subtitle={
            analytics.totals.estimatedCostUSD > 0
              ? `~$${analytics.totals.estimatedCostUSD.toFixed(2)} estimated`
              : undefined
          }
        />
```

- [ ] **Step 3: Add HeatmapCard section after the Line Chart**

After the closing `</div>` of the Line Chart section (after line 79), add:

```tsx
      <HeatmapCard daily={analytics.daily} hourly={analytics.hourly} />
```

- [ ] **Step 4: Update Projects Table cost column to show estimated indicator**

Replace the Cost cell rendering in the table body (line 139):

```tsx
                  <td className="px-3 py-2.5 text-right text-amber-400 font-mono">
                    ${(p.costUSD + p.estimatedCostUSD).toFixed(4)}
                    {p.estimatedCostUSD > 0 && (
                      <span className="text-slate-500 ml-0.5" title="Includes estimated costs for subscription sessions">*</span>
                    )}
                  </td>
```

- [ ] **Step 5: Verify build**

Run: `npx nx build electron 2>&1 | tail -10`
Expected: Build succeeds.

- [ ] **Step 6: Run the app and verify**

Run: `npx nx serve electron`

Verify in the Token Dashboard:
1. Stat cards show cost values (with estimated subtitle if subscription sessions exist)
2. Activity Heatmap section appears between Line Chart and charts grid
3. Days view shows GitHub-style calendar with colored cells
4. Hours view shows 24h grid when toggled
5. Tooltips appear on hover with cost and session info
6. Projects table shows `*` on projects with estimated costs

- [ ] **Step 7: Commit**

```bash
git add apps/claude-inspector/src/pages/token-dashboard-page.tsx
git commit -m "feat: add heatmap and estimated cost indicators to token dashboard"
```

---

## Verification Checklist

After all tasks are complete:

- [ ] `npx nx build electron` succeeds with no type errors
- [ ] App launches and Token Dashboard loads data
- [ ] Pricing catalog correctly calculates costs for sessions with `costUSD: 0`
- [ ] Heatmap Days view renders 16-week calendar with intensity colors
- [ ] Heatmap Hours view renders 24h × 30-day grid
- [ ] Toggle smoothly animates between views
- [ ] Tooltips show correct cost breakdown (real + estimated)
- [ ] StatCard shows estimated cost subtitle when applicable
- [ ] Projects table shows `*` indicator for estimated costs
