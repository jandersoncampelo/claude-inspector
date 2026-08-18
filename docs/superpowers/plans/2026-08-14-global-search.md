# Global Search — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Wire the decorative `SearchField` into a working global search (sessions + plans + projects) surfaced via a ⌘K command palette.

**Architecture:** New `SearchService` on the server scans JSONL/MD/dir names on demand. New `search` IPC channel. New `SearchPalette` overlay + `useSearch` debounce hook on the client. `ConsolePage` owns the ⌘K listener and palette state.

**Tech Stack:** TypeScript, React 19, node:readline (server), existing IPC + dark-theme patterns

**Spec:** `docs/superpowers/specs/2026-08-14-global-search-design.md`

---

## File Structure

### New Files
| File | Responsibility |
|---|---|
| `apps/server/src/services/search-service.ts` | SearchService: scan sessions/plans/projects, return SearchResult[] |
| `apps/claude-inspector/src/components/search/search-palette.tsx` | Command palette overlay: input, grouped results, keyboard nav |
| `apps/claude-inspector/src/hooks/use-search.ts` | Debounced search hook (300 ms, cancel in-flight, min 2 chars) |

### Modified Files
| File | Change |
|---|---|
| `apps/claude-inspector/src/types/ipc.ts` | Add `SearchResult` interface + `'search'` to `IpcChannelMap` |
| `apps/server/src/main.ts` | Import `SearchService`, add `'search'` handler in `createHandlers` |
| `apps/claude-inspector/src/components/core/search-field.tsx` | Update JSDoc (no longer a shell) |
| `apps/claude-inspector/src/components/console/console-header.tsx` | Add `onSearchClick` prop, pass to `SearchField` |
| `apps/claude-inspector/src/pages/console-page.tsx` | Add `searchOpen` state, ⌘K listener, render `SearchPalette`, pass nav callbacks |
| `apps/server/src/main.spec.ts` | Add `search` handler tests |
| `apps/server/src/__fixtures__/claude/projects/C--test-project/abc123.jsonl` | Fixture session with searchable message text |
| `apps/server/src/__fixtures__/claude/plans/test-plan.md` | Fixture plan with searchable text |

---

## Task 1: IPC Types

**Files:**
- Modify: `apps/claude-inspector/src/types/ipc.ts`

- [x] **Step 1: Add SearchResult interface**

After the `PlanContent` interface (line 194), add:

```typescript
export interface SearchResult {
  type: 'session' | 'plan' | 'project';
  title: string;
  snippet: string;
  projectRawName?: string;
  sessionFile?: string;
  planFile?: string;
  timestamp: number;
}
```

- [x] **Step 2: Add search channel to IpcChannelMap**

In the `IpcChannelMap` interface (line 198), add after `'get-plan-content'`:

```typescript
  'search': SearchResult[];
```

- [x] **Step 3: Commit**

```bash
git add apps/claude-inspector/src/types/ipc.ts
git commit -m "feat: add SearchResult type and search IPC channel"
```

---

## Task 2: SearchService

**Files:**
- Create: `apps/server/src/services/search-service.ts`

- [x] **Step 1: Create search-service.ts**

```typescript
import fs from 'node:fs/promises';
import path from 'node:path';
import readline from 'node:readline';
import { createReadStream } from 'node:fs';

export interface SearchResult {
  type: 'session' | 'plan' | 'project';
  title: string;
  snippet: string;
  projectRawName?: string;
  sessionFile?: string;
  planFile?: string;
  timestamp: number;
}

const DEFAULT_LIMIT = 50;
const MIN_QUERY = 2;
const SNIPPET_RADIUS = 60;

export class SearchService {
  private claudeDir: string;

  constructor(claudeDir: string) {
    this.claudeDir = claudeDir;
  }

  async search(query: string, limit: number = DEFAULT_LIMIT): Promise<SearchResult[]> {
    const q = query.trim().toLowerCase();
    if (q.length < MIN_QUERY) return [];

    const results: SearchResult[] = [];
    await this.searchProjects(q, results, limit);
    if (results.length >= limit) return this.rank(results, limit);
    await this.searchPlans(q, results, limit);
    if (results.length >= limit) return this.rank(results, limit);
    await this.searchSessions(q, results, limit);
    return this.rank(results, limit);
  }

  private rank(results: SearchResult[], limit: number): SearchResult[] {
    return results.sort((a, b) => b.timestamp - a.timestamp).slice(0, limit);
  }

  private makeSnippet(text: string, matchIndex: number, queryLen: number): string {
    const start = Math.max(0, matchIndex - SNIPPET_RADIUS);
    const end = Math.min(text.length, matchIndex + queryLen + SNIPPET_RADIUS);
    const prefix = start > 0 ? '…' : '';
    const suffix = end < text.length ? '…' : '';
    return (prefix + text.slice(start, end).trim() + suffix).replace(/\s+/g, ' ');
  }

  private async searchProjects(q: string, results: SearchResult[], limit: number): Promise<void> {
    const projectsDir = path.join(this.claudeDir, 'projects');
    let dirs: string[];
    try { dirs = await fs.readdir(projectsDir); } catch { return; }

    for (const rawName of dirs) {
      if (results.length >= limit) return;
      const displayName = this.decodeProjectName(rawName);
      const idx = displayName.toLowerCase().indexOf(q);
      if (idx >= 0) {
        const stat = await fs.stat(path.join(projectsDir, rawName)).catch(() => null);
        results.push({
          type: 'project',
          title: displayName,
          snippet: this.makeSnippet(displayName, idx, q.length),
          projectRawName: rawName,
          timestamp: stat?.mtimeMs ?? 0,
        });
      }
    }
  }

  private async searchPlans(q: string, results: SearchResult[], limit: number): Promise<void> {
    const plansDir = path.join(this.claudeDir, 'plans');
    let files: string[];
    try { files = await fs.readdir(plansDir); } catch { return; }

    for (const fileName of files) {
      if (results.length >= limit) return;
      if (!fileName.endsWith('.md')) continue;
      const filePath = path.join(plansDir, fileName);
      try {
        const content = await fs.readFile(filePath, 'utf-8');
        const idx = content.toLowerCase().indexOf(q);
        if (idx >= 0) {
          const stat = await fs.stat(filePath);
          results.push({
            type: 'plan',
            title: this.planDisplayName(fileName),
            snippet: this.makeSnippet(content, idx, q.length),
            planFile: fileName,
            timestamp: stat.mtimeMs,
          });
        }
      } catch { /* skip unreadable */ }
    }
  }

  private async searchSessions(q: string, results: SearchResult[], limit: number): Promise<void> {
    const projectsDir = path.join(this.claudeDir, 'projects');
    let projectDirs: string[];
    try { projectDirs = await fs.readdir(projectsDir); } catch { return; }

    for (const rawName of projectDirs) {
      if (results.length >= limit) return;
      const projectPath = path.join(projectsDir, rawName);
      const stat = await fs.stat(projectPath).catch(() => null);
      if (!stat?.isDirectory()) continue;

      const jsonlFiles = await this.getJsonlFiles(projectPath);
      for (const jsonlFile of jsonlFiles) {
        if (results.length >= limit) return;
        const filePath = path.join(projectPath, jsonlFile);
        const result = await this.searchSessionFile(filePath, q, rawName, jsonlFile);
        if (result) results.push(result);
      }
    }
  }

  private async searchSessionFile(
    filePath: string, q: string, projectRawName: string, jsonlFile: string
  ): Promise<SearchResult | null> {
    let bestMatch: { snippet: string; timestamp: number } | null = null;

    try {
      const stream = createReadStream(filePath, 'utf-8');
      const rl = readline.createInterface({ input: stream });
      for await (const line of rl) {
        if (!line.trim()) continue;
        let entry: Record<string, any>;
        try { entry = JSON.parse(line); } catch { continue; }

        const texts = this.extractText(entry);
        const ts = entry.timestamp ?? '';
        for (const text of texts) {
          const idx = text.toLowerCase().indexOf(q);
          if (idx >= 0) {
            const tsMs = ts ? new Date(ts).getTime() : 0;
            if (!bestMatch || tsMs > bestMatch.timestamp) {
              bestMatch = { snippet: this.makeSnippet(text, idx, q.length), timestamp: tsMs };
            }
            break;
          }
        }
      }
    } catch { /* skip unreadable */ }

    if (!bestMatch) return null;
    return {
      type: 'session',
      title: jsonlFile.replace(/\.jsonl$/, ''),
      snippet: bestMatch.snippet,
      projectRawName,
      sessionFile: jsonlFile.replace(/\.jsonl$/, ''),
      timestamp: bestMatch.timestamp,
    };
  }

  private extractText(entry: Record<string, any>): string[] {
    const texts: string[] = [];
    const content = entry.message?.content;
    if (typeof content === 'string') {
      texts.push(content);
    } else if (Array.isArray(content)) {
      for (const block of content) {
        if (block.type === 'text' && typeof block.text === 'string') texts.push(block.text);
        else if (block.type === 'thinking' && typeof block.thinking === 'string') texts.push(block.thinking);
      }
    }
    return texts;
  }

  private decodeProjectName(rawName: string): string {
    const parts = rawName.replace(/^[Cc]--/, '').split('-');
    return parts[parts.length - 1] || rawName;
  }

  private planDisplayName(fileName: string): string {
    return fileName.slice(0, -3).split('-')
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  }

  private async getJsonlFiles(dirPath: string): Promise<string[]> {
    try {
      const entries = await fs.readdir(dirPath);
      return entries.filter((e) => e.endsWith('.jsonl'));
    } catch { return []; }
  }
}
```

- [x] **Step 2: Commit**

```bash
git add apps/server/src/services/search-service.ts
git commit -m "feat: add SearchService with on-demand substring scan over sessions, plans, projects"
```

---

## Task 3: Wire Server Handler

**Files:**
- Modify: `apps/server/src/main.ts`

- [x] **Step 1: Add import**

After the `PlanService` import (line 9), add:

```typescript
import { SearchService } from './services/search-service.js';
```

- [x] **Step 2: Instantiate service in createHandlers**

After `const planService = new PlanService(claudeDir);` (line 21), add:

```typescript
  const searchService = new SearchService(claudeDir);
```

- [x] **Step 3: Add search handler**

In the returned handlers object (after `'get-plan-content'`, before the closing `};`), add:

```typescript
    'search': async (args) =>
      searchService.search(
        (args?.['query'] as string | undefined) ?? '',
        args?.['limit'] as number | undefined
      ),
```

- [x] **Step 4: Verify build**

Run: `npx nx build server 2>&1 | tail -10`
Expected: Build succeeds with no type errors.

- [x] **Step 5: Commit**

```bash
git add apps/server/src/main.ts
git commit -m "feat: wire search handler into server"
```

---

## Task 4: Debounced Search Hook

**Files:**
- Create: `apps/claude-inspector/src/hooks/use-search.ts`

- [x] **Step 1: Create use-search.ts**

```typescript
import { useState, useEffect } from 'react';
import type { SearchResult } from '../types/ipc';

export function useSearch(query: string, debounceMs = 300) {
  const [debounced, setDebounced] = useState(query);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query), debounceMs);
    return () => clearTimeout(t);
  }, [query, debounceMs]);

  useEffect(() => {
    const q = debounced.trim();
    if (q.length < 2) {
      setResults([]);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    window.api
      .invoke('search', { query: q, limit: 50 })
      .then((r) => { if (!cancelled) setResults(r as SearchResult[]); })
      .catch(() => { if (!cancelled) setResults([]); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [debounced]);

  return { results, loading };
}
```

- [x] **Step 2: Commit**

```bash
git add apps/claude-inspector/src/hooks/use-search.ts
git commit -m "feat: add useSearch hook with 300ms debounce and in-flight cancellation"
```

---

## Task 5: Search Palette Component

**Files:**
- Create: `apps/claude-inspector/src/components/search/search-palette.tsx`

- [x] **Step 1: Create search-palette.tsx**

```tsx
import { useState, useEffect, useRef } from 'react';
import { useSearch } from '../../hooks/use-search';
import type { SearchResult } from '../../types/ipc';

interface SearchPaletteProps {
  open: boolean;
  onClose: () => void;
  onSelectSession: (projectRawName: string, sessionFile: string) => void;
  onSelectProject: (projectRawName: string) => void;
  onSelectPlan: (planFile: string) => void;
}

const TYPE_LABEL: Record<SearchResult['type'], string> = {
  session: 'Sessão',
  plan: 'Plano',
  project: 'Projeto',
};

const TYPE_COLOR: Record<SearchResult['type'], string> = {
  session: 'text-cyan-400 bg-cyan-950',
  plan: 'text-amber-400 bg-amber-950',
  project: 'text-violet-400 bg-violet-950',
};

export function SearchPalette({
  open, onClose, onSelectSession, onSelectProject, onSelectPlan,
}: SearchPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const { results, loading } = useSearch(query);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [results]);

  const pick = (r: SearchResult) => {
    if (r.type === 'session' && r.projectRawName && r.sessionFile) {
      onSelectSession(r.projectRawName, r.sessionFile);
    } else if (r.type === 'project' && r.projectRawName) {
      onSelectProject(r.projectRawName);
    } else if (r.type === 'plan' && r.planFile) {
      onSelectPlan(r.planFile);
    }
    onClose();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && results[activeIndex]) {
      e.preventDefault();
      pick(results[activeIndex]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[15vh] bg-black/60"
      onClick={onClose}
    >
      <div
        className="w-[640px] max-w-[90vw] max-h-[60vh] bg-slate-900 border border-slate-700 rounded-xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-800">
          <span className="text-slate-500 text-sm">⌕</span>
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Buscar sessões, planos, projetos…"
            className="flex-1 bg-transparent text-slate-200 text-sm outline-none placeholder:text-slate-600"
          />
          {loading && <span className="text-xs text-slate-500">…</span>}
          <span className="font-mono text-[10px] text-slate-600 border border-slate-700 rounded px-1 py-px">ESC</span>
        </div>

        <div className="flex-1 overflow-y-auto">
          {query.trim().length < 2 ? (
            <p className="text-slate-500 text-sm text-center py-8">
              Digite ao menos 2 caracteres para buscar.
            </p>
          ) : results.length === 0 ? (
            <p className="text-slate-500 text-sm text-center py-8">
              {loading ? 'Buscando…' : 'Nenhum resultado.'}
            </p>
          ) : (
            results.map((r, i) => (
              <button
                key={`${r.type}:${r.title}:${i}`}
                onClick={() => pick(r)}
                onMouseEnter={() => setActiveIndex(i)}
                className={`w-full text-left px-4 py-2.5 flex items-start gap-3 border-b border-slate-800/50 transition-colors ${
                  i === activeIndex ? 'bg-slate-800' : 'hover:bg-slate-800/50'
                }`}
              >
                <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded shrink-0 ${TYPE_COLOR[r.type]}`}>
                  {TYPE_LABEL[r.type]}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-xs text-slate-300 truncate">{r.title}</div>
                  <div className="text-[11px] text-slate-500 truncate">{r.snippet}</div>
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
```

- [x] **Step 2: Commit**

```bash
git add apps/claude-inspector/src/components/search/search-palette.tsx
git commit -m "feat: add SearchPalette command overlay with keyboard navigation"
```

---

## Task 6: Wire Frontend

**Files:**
- Modify: `apps/claude-inspector/src/components/core/search-field.tsx`
- Modify: `apps/claude-inspector/src/components/console/console-header.tsx`
- Modify: `apps/claude-inspector/src/pages/console-page.tsx`

- [x] **Step 1: Update SearchField JSDoc**

In `search-field.tsx`, replace the JSDoc on line 8:

```typescript
/** Header-wide global search trigger with a ⌘K cap. Opens the search palette on click. */
```

- [x] **Step 2: Add onSearchClick to ConsoleHeader**

In `console-header.tsx`, add `onSearchClick` to the props interface and destructure, then pass it to `SearchField`:

```tsx
      <SearchField onClick={onSearchClick} />
```

- [x] **Step 3: Add palette state, ⌘K listener, and render in ConsolePage**

In `console-page.tsx`:

- Merge `useEffect` into the existing React import: `import { useEffect, useMemo, useState } from 'react';`
- Add `import { SearchPalette } from '../components/search/search-palette';`
- Add `const [searchOpen, setSearchOpen] = useState(false);`
- Add the ⌘K `keydown` listener in a `useEffect`
- Pass `onSearchClick={() => setSearchOpen(true)}` to `<ConsoleHeader>`
- Render `<SearchPalette>` before the closing `</div>`, wired to `openSession`, `openProject`, `setSelectedPlan`

- [x] **Step 4: Verify build**

Run: `npx nx build server 2>&1 | tail -10`
Expected: Build succeeds with no type errors.

- [x] **Step 5: Commit**

```bash
git add apps/claude-inspector/src/components/core/search-field.tsx apps/claude-inspector/src/components/console/console-header.tsx apps/claude-inspector/src/pages/console-page.tsx
git commit -m "feat: wire search palette into console with ⌘K shortcut"
```

---

## Task 7: Test Fixtures + Server Tests

**Files:**
- Create: `apps/server/src/__fixtures__/claude/projects/C--test-project/abc123.jsonl`
- Create: `apps/server/src/__fixtures__/claude/plans/test-plan.md`
- Modify: `apps/server/src/main.spec.ts`

- [x] **Step 1: Create fixture session JSONL**

`apps/server/src/__fixtures__/claude/projects/C--test-project/abc123.jsonl`:

```jsonl
{"type":"user","message":{"role":"user","content":"How do I implement a search feature in React?"},"timestamp":"2026-08-14T10:00:00.000Z"}
{"type":"assistant","message":{"role":"assistant","content":[{"type":"text","text":"You can build a command palette with a debounced input and keyboard navigation."}]},"timestamp":"2026-08-14T10:00:05.000Z"}
```

- [x] **Step 2: Create fixture plan**

`apps/server/src/__fixtures__/claude/plans/test-plan.md`:

```markdown
# Test Plan

This plan describes how to implement global search across sessions and plans.
```

- [x] **Step 3: Add search tests to main.spec.ts**

```typescript
  it('returns matching search results', async () => {
    const { status, body } = await post(port, 'search', { query: 'search' });
    expect(status).toBe(200);
    expect(Array.isArray(body)).toBe(true);
    const results = body as Array<{ type: string; snippet: string }>;
    expect(results.length).toBeGreaterThan(0);
    expect(results.some((r) => r.type === 'session')).toBe(true);
    expect(results.some((r) => r.type === 'plan')).toBe(true);
  });

  it('returns empty array for short query', async () => {
    const { status, body } = await post(port, 'search', { query: 's' });
    expect(status).toBe(200);
    expect(body).toEqual([]);
  });
```

- [x] **Step 4: Run tests**

Run: `npx nx test server 2>&1 | tail -20`
Expected: All tests pass, including the two new search tests.

- [x] **Step 5: Commit**

```bash
git add apps/server/src/__fixtures__ apps/server/src/main.spec.ts
git commit -m "test: add search handler tests with fixture session and plan"
```

---

## Verification Checklist

After all tasks are complete:

- [ ] `npx nx build server` succeeds with no type errors
- [ ] `npx nx test server` passes, including new search tests
- [ ] App launches (`npm run dev`) and the console loads
- [ ] Clicking the header search field opens the palette
- [ ] ⌘K / Ctrl+K toggles the palette
- [ ] Escape closes the palette
- [ ] Typing < 2 chars shows the minimum-length hint
- [ ] Typing a term present in a session message returns a session result with a snippet
- [ ] Typing a term present in a plan returns a plan result with a snippet
- [ ] Typing a project name returns a project result
- [ ] Arrow keys move the active row; Enter selects it
- [ ] Selecting a session result opens the session drawer
- [ ] Selecting a project result opens the drawer at the session list
- [ ] Selecting a plan result selects the plan in the PlansPanel
- [ ] Results are sorted by recency (newest first)
