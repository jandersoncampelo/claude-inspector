# Chat History, Token Dashboard & Plan Viewer — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add chat history replay, per-session/project/global token analytics, and Plan mode viewing to the Claude Inspector Electron app.

**Architecture:** Expand the existing IPC + React architecture. New `SessionParserService` in the Electron main process reads `.jsonl` files from `~/.claude/projects/`. Two new IPC channels (`get-session-detail` and `get-token-analytics`) expose parsed data. The React frontend gains sub-routes under `/projects` for drill-down and a new `/tokens` page for the dashboard. `react-markdown` renders assistant messages.

**Tech Stack:** Electron 41, React 19, React Router 7, TypeScript, Recharts 3, Tailwind CSS 4, react-markdown (new dep)

---

## File Structure

### New Files

| File | Responsibility |
|------|---------------|
| `apps/electron/src/services/session-parser.ts` | Parses JSONL session files — message classification, token extraction, analytics aggregation |
| `apps/claude-inspector/src/pages/project-sessions-page.tsx` | Session table for a single project (drill-down level 2) |
| `apps/claude-inspector/src/pages/chat-replay-page.tsx` | Full chat replay view (drill-down level 3) |
| `apps/claude-inspector/src/pages/token-dashboard-page.tsx` | Global token analytics dashboard |
| `apps/claude-inspector/src/components/session-table.tsx` | Sortable session table component |
| `apps/claude-inspector/src/components/chat-message.tsx` | Renders a single message by type (user/assistant/system/tool) |
| `apps/claude-inspector/src/components/tool-call-block.tsx` | Collapsible tool call/result block with JSON formatting |
| `apps/claude-inspector/src/components/breadcrumb.tsx` | Breadcrumb navigation for project drill-down |
| `apps/claude-inspector/src/components/period-selector.tsx` | Period selector (7d/30d/90d/all) |
| `apps/claude-inspector/src/components/token-line-chart.tsx` | Line chart for temporal trend |
| `apps/claude-inspector/src/components/project-bar-chart.tsx` | Horizontal stacked bar chart by project |
| `apps/claude-inspector/src/components/token-donut-chart.tsx` | Donut chart for token type breakdown |

### Modified Files

| File | What changes |
|------|-------------|
| `apps/electron/src/ipc/channels.ts` | Add `GET_SESSION_DETAIL` and `GET_TOKEN_ANALYTICS` channels |
| `apps/electron/src/ipc/handlers.ts` | Register new IPC handlers using SessionParserService |
| `apps/electron/src/preload.ts` | Add new channels to whitelist |
| `apps/claude-inspector/src/types/ipc.ts` | Add `SessionMessage`, `SessionDetail`, `TokenAnalytics` types + update `IpcChannelMap` |
| `apps/claude-inspector/src/app/app.tsx` | Add new routes (`/projects/:projectName`, `/projects/:projectName/:sessionFile`, `/tokens`) |
| `apps/claude-inspector/src/components/layout.tsx` | Add "Token Usage" nav item to sidebar |
| `apps/claude-inspector/src/pages/projects-page.tsx` | Add token stats to stat bar, make project cards navigate to drill-down |
| `apps/claude-inspector/src/components/project-card.tsx` | Add token/cost display, change click to navigate instead of expand |
| `package.json` | Add `react-markdown` dependency |

---

## Task 1: Add `react-markdown` dependency

**Files:**
- Modify: `package.json:47-52`

- [ ] **Step 1: Install react-markdown**

Run:
```bash
cd C:/Users/janderson.souza/source/CLAUDE-CONTROL && npm install react-markdown
```

- [ ] **Step 2: Verify installation**

Run:
```bash
cd C:/Users/janderson.souza/source/CLAUDE-CONTROL && node -e "require('react-markdown')"
```
Expected: No error

- [ ] **Step 3: Commit**

```bash
git add package.json package-lock.json
git commit -m "chore: add react-markdown dependency for chat replay rendering"
```

---

## Task 2: Add new types to `ipc.ts`

**Files:**
- Modify: `apps/claude-inspector/src/types/ipc.ts:28-35` (after SessionInfo)
- Modify: `apps/claude-inspector/src/types/ipc.ts:100-107` (IpcChannelMap)

- [ ] **Step 1: Add SessionMessage, SessionDetail, and TokenAnalytics types**

In `apps/claude-inspector/src/types/ipc.ts`, add after the `SessionInfo` interface (after line 35):

```typescript
export type MessageType = 'user' | 'assistant' | 'system' | 'tool_call' | 'tool_result';

export interface SessionMessage {
  type: MessageType;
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

export interface SessionDetail {
  sessionId: string;
  projectName: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  costUSD: number;
  durationMinutes: number;
  messageCount: number;
  model?: string;
  hasPlan: boolean;
  startedAt?: number;
  messages: SessionMessage[];
}

export interface TokenAnalyticsTotals {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  costUSD: number;
  sessions: number;
  messages: number;
}

export interface TokenDailyEntry {
  date: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  costUSD: number;
  sessions: number;
}

export interface TokenByProject {
  project: string;
  inputTokens: number;
  outputTokens: number;
  costUSD: number;
  sessions: number;
}

export interface TokenAnalytics {
  totals: TokenAnalyticsTotals;
  daily: TokenDailyEntry[];
  byProject: TokenByProject[];
}
```

- [ ] **Step 2: Update IpcChannelMap to include new channels**

In `apps/claude-inspector/src/types/ipc.ts`, update the `IpcChannelMap` interface to add the new channels. Replace the existing `IpcChannelMap` (lines 100-107):

```typescript
export interface IpcChannelMap {
  'get-directory-tree': DirNode;
  'get-disk-usage': DiskUsageEntry[];
  'get-projects': ProjectInfo[];
  'get-stats': StatsData;
  'get-settings': SettingsData;
  'get-anatomy': AnatomyItem[];
  'get-session-detail': SessionDetail;
  'get-token-analytics': TokenAnalytics;
}
```

- [ ] **Step 3: Update ElectronApi to support args in invoke**

The current `invoke` doesn't accept arguments. Update the `ElectronApi` interface (lines 111-114) to support an optional args parameter:

```typescript
export interface ElectronApi {
  invoke<K extends keyof IpcChannelMap>(channel: K, args?: unknown): Promise<IpcChannelMap[K]>;
  onFsChanged(callback: () => void): () => void;
}
```

- [ ] **Step 4: Verify types compile**

Run:
```bash
cd C:/Users/janderson.souza/source/CLAUDE-CONTROL && npx nx run claude-inspector:typecheck 2>/dev/null || npx tsc --noEmit -p apps/claude-inspector/tsconfig.app.json
```
Expected: No type errors in the types file (other files may error since we haven't updated them yet — that's expected)

- [ ] **Step 5: Commit**

```bash
git add apps/claude-inspector/src/types/ipc.ts
git commit -m "feat: add SessionMessage, SessionDetail, TokenAnalytics types"
```

---

## Task 3: Create `SessionParserService`

**Files:**
- Create: `apps/electron/src/services/session-parser.ts`

This is the core service that ports the logic from `tools/analyze-claude-sessions.ps1` to TypeScript.

- [ ] **Step 1: Create the session parser service**

Create `apps/electron/src/services/session-parser.ts`:

```typescript
import fs from 'node:fs/promises';
import path from 'node:path';
import readline from 'node:readline';
import { createReadStream } from 'node:fs';

export interface ParsedMessage {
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

export interface SessionSummary {
  sessionFile: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  costUSD: number;
  durationMinutes: number;
  messageCount: number;
  hasPlan: boolean;
  startedAt?: string;
  endedAt?: string;
}

export interface AnalyticsTotals {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  costUSD: number;
  sessions: number;
  messages: number;
}

export interface DailyEntry {
  date: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  costUSD: number;
  sessions: number;
}

export interface ProjectEntry {
  project: string;
  inputTokens: number;
  outputTokens: number;
  costUSD: number;
  sessions: number;
}

export interface AnalyticsResult {
  totals: AnalyticsTotals;
  daily: DailyEntry[];
  byProject: ProjectEntry[];
}

export class SessionParserService {
  private claudeDir: string;

  constructor(claudeDir: string) {
    this.claudeDir = claudeDir;
  }

  /**
   * Parse a single JSONL session file and return all messages with full detail.
   */
  /**
   * Parse a single session's JSONL files and return all messages with full detail.
   * projectPath is the project directory, sessionId is the session subdirectory name.
   * Finds and concatenates all .jsonl files within that session subdirectory.
   */
  async getSessionDetail(
    projectPath: string,
    sessionId: string
  ): Promise<{
    messages: ParsedMessage[];
    summary: SessionSummary;
  }> {
    const sessionDir = path.join(projectPath, sessionId);
    const jsonlFiles = await this.getJsonlFiles(sessionDir);
    if (jsonlFiles.length === 0) {
      // Fallback: sessionId might be a direct .jsonl file path
      const directPath = path.join(projectPath, sessionId);
      const stat = await fs.stat(directPath).catch(() => null);
      if (stat?.isFile()) {
        jsonlFiles.push(sessionId);
      }
    }

    // Merge all JSONL files from the session
    const allLines: Record<string, any>[] = [];
    for (const file of jsonlFiles) {
      const filePath = path.join(sessionDir, file);
      const lines = await this.readJsonlLines(filePath);
      allLines.push(...lines);
    }

    // Sort by timestamp
    allLines.sort((a, b) => {
      const tsA = a.timestamp ?? '';
      const tsB = b.timestamp ?? '';
      return tsA.localeCompare(tsB);
    });
    const messages: ParsedMessage[] = [];
    let inputTokens = 0;
    let outputTokens = 0;
    let cacheReadTokens = 0;
    let cacheWriteTokens = 0;
    let costUSD = 0;
    let firstTs: string | undefined;
    let lastTs: string | undefined;
    let hasPlan = false;

    for (const entry of allLines) {
      const timestamp = entry.timestamp ?? '';

      if (timestamp) {
        if (!firstTs || timestamp < firstTs) firstTs = timestamp;
        if (!lastTs || timestamp > lastTs) lastTs = timestamp;
      }

      // Extract cost
      if (typeof entry.costUSD === 'number') {
        costUSD += entry.costUSD;
      }

      // Extract usage from message
      const usage = entry.message?.usage;
      let msgUsage: ParsedMessage['usage'] | undefined;
      if (usage) {
        const inp = usage.input_tokens ?? 0;
        const out = usage.output_tokens ?? 0;
        const cacheRead = usage.cache_read_input_tokens ?? 0;
        const cacheWrite = usage.cache_creation_input_tokens ?? 0;
        inputTokens += inp;
        outputTokens += out;
        cacheReadTokens += cacheRead;
        cacheWriteTokens += cacheWrite;
        msgUsage = {
          inputTokens: inp,
          outputTokens: out,
          cacheReadTokens: cacheRead,
          cacheWriteTokens: cacheWrite,
        };
      }

      // Classify and extract messages
      const parsed = this.classifyEntry(entry, timestamp, msgUsage);
      if (parsed.length > 0) {
        messages.push(...parsed);
      }

      // Detect plan mode
      if (!hasPlan) {
        hasPlan = this.detectPlanMode(entry);
      }
    }

    const durationMinutes =
      firstTs && lastTs
        ? (new Date(lastTs).getTime() - new Date(firstTs).getTime()) / 60000
        : 0;

    return {
      messages,
      summary: {
        sessionFile: sessionId,
        inputTokens,
        outputTokens,
        cacheReadTokens,
        cacheWriteTokens,
        costUSD: Math.round(costUSD * 10000) / 10000,
        durationMinutes: Math.round(durationMinutes * 10) / 10,
        messageCount: messages.filter(
          (m) => m.type === 'user' || m.type === 'assistant'
        ).length,
        hasPlan,
        startedAt: firstTs,
        endedAt: lastTs,
      },
    };
  }

  /**
   * Aggregate token analytics across all projects for the dashboard.
   */
  async getTokenAnalytics(days?: number): Promise<AnalyticsResult> {
    const projectsDir = path.join(this.claudeDir, 'projects');
    const cutoff = days
      ? new Date(Date.now() - days * 86400000).toISOString()
      : undefined;

    let projectDirs: string[];
    try {
      projectDirs = await fs.readdir(projectsDir);
    } catch {
      return this.emptyAnalytics();
    }

    const totals: AnalyticsTotals = {
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      costUSD: 0,
      sessions: 0,
      messages: 0,
    };

    const dailyMap = new Map<string, DailyEntry>();
    const projectMap = new Map<string, ProjectEntry>();

    for (const rawName of projectDirs) {
      const projectPath = path.join(projectsDir, rawName);
      const stat = await fs.stat(projectPath).catch(() => null);
      if (!stat?.isDirectory()) continue;

      const projectName = this.decodeProjectName(rawName);
      let projectEntry = projectMap.get(projectName);
      if (!projectEntry) {
        projectEntry = {
          project: projectName,
          inputTokens: 0,
          outputTokens: 0,
          costUSD: 0,
          sessions: 0,
        };
        projectMap.set(projectName, projectEntry);
      }

      // Scan session directories for JSONL files
      const sessionDirs = await this.getSubdirectories(projectPath);
      for (const sessionDir of sessionDirs) {
        const sessionPath = path.join(projectPath, sessionDir);
        const jsonlFiles = await this.getJsonlFiles(sessionPath);

        for (const jsonlFile of jsonlFiles) {
          const filePath = path.join(sessionPath, jsonlFile);
          const summary = await this.summarizeSession(filePath, cutoff);
          if (!summary) continue;

          totals.inputTokens += summary.inputTokens;
          totals.outputTokens += summary.outputTokens;
          totals.cacheReadTokens += summary.cacheReadTokens;
          totals.cacheWriteTokens += summary.cacheWriteTokens;
          totals.costUSD += summary.costUSD;
          totals.sessions++;
          totals.messages += summary.messageCount;

          projectEntry.inputTokens += summary.inputTokens;
          projectEntry.outputTokens += summary.outputTokens;
          projectEntry.costUSD += summary.costUSD;
          projectEntry.sessions++;

          // Aggregate daily
          if (summary.startedAt) {
            const date = summary.startedAt.slice(0, 10); // YYYY-MM-DD
            let daily = dailyMap.get(date);
            if (!daily) {
              daily = {
                date,
                inputTokens: 0,
                outputTokens: 0,
                cacheReadTokens: 0,
                costUSD: 0,
                sessions: 0,
              };
              dailyMap.set(date, daily);
            }
            daily.inputTokens += summary.inputTokens;
            daily.outputTokens += summary.outputTokens;
            daily.cacheReadTokens += summary.cacheReadTokens;
            daily.costUSD += summary.costUSD;
            daily.sessions++;
          }
        }
      }
    }

    totals.costUSD = Math.round(totals.costUSD * 10000) / 10000;

    const daily = Array.from(dailyMap.values()).sort((a, b) =>
      a.date.localeCompare(b.date)
    );
    const byProject = Array.from(projectMap.values())
      .filter((p) => p.sessions > 0)
      .sort((a, b) => b.inputTokens + b.outputTokens - (a.inputTokens + a.outputTokens));

    return { totals, daily, byProject };
  }

  // ---- Private helpers ----

  private async readJsonlLines(filePath: string): Promise<Record<string, any>[]> {
    const results: Record<string, any>[] = [];
    try {
      const stream = createReadStream(filePath, 'utf-8');
      const rl = readline.createInterface({ input: stream });
      for await (const line of rl) {
        if (!line.trim()) continue;
        try {
          results.push(JSON.parse(line));
        } catch {
          // skip malformed lines
        }
      }
    } catch {
      // file missing or unreadable
    }
    return results;
  }

  private classifyEntry(
    entry: Record<string, any>,
    timestamp: string,
    usage?: ParsedMessage['usage']
  ): ParsedMessage[] {
    const messages: ParsedMessage[] = [];

    // System messages
    if (entry.type === 'system') {
      messages.push({
        type: 'system',
        timestamp,
        content: typeof entry.message === 'string' ? entry.message : JSON.stringify(entry.message),
        usage,
        costUSD: entry.costUSD,
      });
      return messages;
    }

    // User/human messages
    if (entry.type === 'human' || entry.role === 'user') {
      const content =
        typeof entry.message?.content === 'string'
          ? entry.message.content
          : Array.isArray(entry.message?.content)
            ? entry.message.content
                .filter((b: any) => b.type === 'text')
                .map((b: any) => b.text)
                .join('\n')
            : JSON.stringify(entry.message?.content ?? entry.message ?? '');
      messages.push({
        type: 'user',
        timestamp,
        content,
        usage,
        costUSD: entry.costUSD,
      });
      return messages;
    }

    // Assistant messages (may contain text + tool_use blocks)
    if (entry.type === 'assistant' || entry.role === 'assistant') {
      const contentBlocks = entry.message?.content;

      if (typeof contentBlocks === 'string') {
        messages.push({
          type: 'assistant',
          timestamp,
          content: contentBlocks,
          usage,
          costUSD: entry.costUSD,
        });
        return messages;
      }

      if (Array.isArray(contentBlocks)) {
        for (const block of contentBlocks) {
          if (block.type === 'text') {
            messages.push({
              type: 'assistant',
              timestamp,
              content: block.text,
              usage,
              costUSD: entry.costUSD,
            });
          } else if (block.type === 'tool_use') {
            messages.push({
              type: 'tool_call',
              timestamp,
              content: `Tool: ${block.name}`,
              toolName: block.name,
              toolInput: block.input,
            });
          }
        }
        return messages;
      }

      // Fallback
      messages.push({
        type: 'assistant',
        timestamp,
        content: JSON.stringify(contentBlocks ?? ''),
        usage,
        costUSD: entry.costUSD,
      });
      return messages;
    }

    // Tool results
    if (entry.type === 'tool_result') {
      messages.push({
        type: 'tool_result',
        timestamp,
        content: typeof entry.content === 'string' ? entry.content : JSON.stringify(entry.content ?? ''),
        toolName: entry.tool_use_id,
        toolResult: entry.content,
      });
      return messages;
    }

    return messages;
  }

  private detectPlanMode(entry: Record<string, any>): boolean {
    const contentBlocks = entry.message?.content;
    if (!Array.isArray(contentBlocks)) return false;
    return contentBlocks.some(
      (block: any) =>
        block.type === 'tool_use' &&
        (block.name === 'EnterPlanMode' || block.name === 'ExitPlanMode')
    );
  }

  private async summarizeSession(
    filePath: string,
    cutoff?: string
  ): Promise<SessionSummary | null> {
    let inputTokens = 0;
    let outputTokens = 0;
    let cacheReadTokens = 0;
    let cacheWriteTokens = 0;
    let costUSD = 0;
    let messageCount = 0;
    let firstTs: string | undefined;
    let lastTs: string | undefined;
    let hasPlan = false;

    try {
      const stream = createReadStream(filePath, 'utf-8');
      const rl = readline.createInterface({ input: stream });

      for await (const line of rl) {
        if (!line.trim()) continue;
        let entry: Record<string, any>;
        try {
          entry = JSON.parse(line);
        } catch {
          continue;
        }

        const ts = entry.timestamp;
        if (cutoff && ts && ts < cutoff) continue;

        if (ts) {
          if (!firstTs || ts < firstTs) firstTs = ts;
          if (!lastTs || ts > lastTs) lastTs = ts;
        }

        if (typeof entry.costUSD === 'number') {
          costUSD += entry.costUSD;
        }

        const usage = entry.message?.usage;
        if (usage) {
          messageCount++;
          inputTokens += usage.input_tokens ?? 0;
          outputTokens += usage.output_tokens ?? 0;
          cacheReadTokens += usage.cache_read_input_tokens ?? 0;
          cacheWriteTokens += usage.cache_creation_input_tokens ?? 0;
        }

        if (!hasPlan) {
          hasPlan = this.detectPlanMode(entry);
        }
      }
    } catch {
      return null;
    }

    if (messageCount === 0) return null;

    const durationMinutes =
      firstTs && lastTs
        ? (new Date(lastTs).getTime() - new Date(firstTs).getTime()) / 60000
        : 0;

    return {
      sessionFile: path.basename(filePath),
      inputTokens,
      outputTokens,
      cacheReadTokens,
      cacheWriteTokens,
      costUSD: Math.round(costUSD * 10000) / 10000,
      durationMinutes: Math.round(durationMinutes * 10) / 10,
      messageCount,
      hasPlan,
      startedAt: firstTs,
      endedAt: lastTs,
    };
  }

  private decodeProjectName(rawName: string): string {
    const parts = rawName.replace(/^[Cc]--/, '').split('-');
    return parts[parts.length - 1] || rawName;
  }

  private async getSubdirectories(dirPath: string): Promise<string[]> {
    try {
      const entries = await fs.readdir(dirPath, { withFileTypes: true });
      return entries.filter((e) => e.isDirectory()).map((e) => e.name);
    } catch {
      return [];
    }
  }

  private async getJsonlFiles(dirPath: string): Promise<string[]> {
    try {
      const entries = await fs.readdir(dirPath);
      return entries.filter((e) => e.endsWith('.jsonl'));
    } catch {
      return [];
    }
  }

  private emptyAnalytics(): AnalyticsResult {
    return {
      totals: {
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        costUSD: 0,
        sessions: 0,
        messages: 0,
      },
      daily: [],
      byProject: [],
    };
  }
}
```

- [ ] **Step 2: Verify the file compiles**

Run:
```bash
cd C:/Users/janderson.souza/source/CLAUDE-CONTROL && npx tsc --noEmit apps/electron/src/services/session-parser.ts 2>&1 || echo "Check errors above"
```

- [ ] **Step 3: Commit**

```bash
git add apps/electron/src/services/session-parser.ts
git commit -m "feat: add SessionParserService for JSONL parsing and token analytics"
```

---

## Task 4: Register new IPC channels

**Files:**
- Modify: `apps/electron/src/ipc/channels.ts:1-9`
- Modify: `apps/electron/src/ipc/handlers.ts:1-46`
- Modify: `apps/electron/src/preload.ts:5-11`

- [ ] **Step 1: Add channel constants**

In `apps/electron/src/ipc/channels.ts`, add two new channels before `FS_CHANGED`:

```typescript
export const IPC_CHANNELS = {
  GET_DIRECTORY_TREE: 'get-directory-tree',
  GET_DISK_USAGE: 'get-disk-usage',
  GET_PROJECTS: 'get-projects',
  GET_STATS: 'get-stats',
  GET_SETTINGS: 'get-settings',
  GET_ANATOMY: 'get-anatomy',
  GET_SESSION_DETAIL: 'get-session-detail',
  GET_TOKEN_ANALYTICS: 'get-token-analytics',
  FS_CHANGED: 'fs-changed',
} as const;
```

- [ ] **Step 2: Register handlers**

In `apps/electron/src/ipc/handlers.ts`, add the import for `SessionParserService` and register the two new handlers. Add after line 4:

```typescript
import { SessionParserService } from '../services/session-parser.js';
```

Inside `registerIpcHandlers`, after the existing handlers (after line 45, before the closing `}`), add:

```typescript
  const sessionParser = new SessionParserService(claudeDir);

  ipcMain.handle(
    IPC_CHANNELS.GET_SESSION_DETAIL,
    async (_event, args: { projectPath: string; sessionFile: string }) => {
      const { messages, summary } = await sessionParser.getSessionDetail(
        args.projectPath,
        args.sessionFile
      );
      return {
        sessionId: args.sessionFile.replace('.jsonl', ''),
        projectName: '',
        ...summary,
        messages,
      };
    }
  );

  ipcMain.handle(
    IPC_CHANNELS.GET_TOKEN_ANALYTICS,
    async (_event, args?: { days?: number }) => {
      return sessionParser.getTokenAnalytics(args?.days);
    }
  );
```

- [ ] **Step 3: Update preload whitelist**

In `apps/electron/src/preload.ts`, update the `validChannels` array (lines 5-11) and the `invoke` function to pass args:

```typescript
contextBridge.exposeInMainWorld('api', {
  invoke: <T>(channel: string, args?: unknown): Promise<T> => {
    const validChannels = [
      'get-directory-tree',
      'get-disk-usage',
      'get-projects',
      'get-stats',
      'get-settings',
      'get-anatomy',
      'get-session-detail',
      'get-token-analytics',
    ];
    if (!validChannels.includes(channel)) {
      return Promise.reject(new Error(`Invalid IPC channel: ${channel}`));
    }
    return ipcRenderer.invoke(channel, args);
  },
  onFsChanged: (callback: () => void): (() => void) => {
    const handler = () => callback();
    ipcRenderer.on('fs-changed', handler);
    return () => ipcRenderer.removeListener('fs-changed', handler);
  },
});
```

- [ ] **Step 4: Commit**

```bash
git add apps/electron/src/ipc/channels.ts apps/electron/src/ipc/handlers.ts apps/electron/src/preload.ts
git commit -m "feat: register get-session-detail and get-token-analytics IPC channels"
```

---

## Task 5: Update `useIpc` hook to support args

**Files:**
- Modify: `apps/claude-inspector/src/hooks/use-ipc.ts`

- [ ] **Step 1: Add args support to useIpc**

Replace the entire file with:

```typescript
import { useState, useEffect } from 'react';
import type { IpcChannelMap } from '../types/ipc';

export function useIpc<K extends keyof IpcChannelMap>(
  channel: K,
  args?: unknown
) {
  const [data, setData] = useState<IpcChannelMap[K] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetch = async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await window.api.invoke(channel, args);
      setData(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetch();
  }, [channel, JSON.stringify(args)]);

  return { data, loading, error, refetch: fetch };
}
```

- [ ] **Step 2: Commit**

```bash
git add apps/claude-inspector/src/hooks/use-ipc.ts
git commit -m "feat: add args support to useIpc hook"
```

---

## Task 6: Create `breadcrumb.tsx` component

**Files:**
- Create: `apps/claude-inspector/src/components/breadcrumb.tsx`

- [ ] **Step 1: Create the breadcrumb component**

Create `apps/claude-inspector/src/components/breadcrumb.tsx`:

```typescript
import { Link } from 'react-router';

interface BreadcrumbSegment {
  label: string;
  to?: string; // if undefined, it's the current (non-clickable) segment
}

interface BreadcrumbProps {
  segments: BreadcrumbSegment[];
}

export function Breadcrumb({ segments }: BreadcrumbProps) {
  return (
    <nav className="flex items-center gap-1.5 text-sm text-slate-400 mb-4">
      {segments.map((segment, i) => (
        <span key={i} className="flex items-center gap-1.5">
          {i > 0 && <span className="text-slate-600">/</span>}
          {segment.to ? (
            <Link
              to={segment.to}
              className="hover:text-white transition-colors"
            >
              {segment.label}
            </Link>
          ) : (
            <span className="text-slate-200">{segment.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add apps/claude-inspector/src/components/breadcrumb.tsx
git commit -m "feat: add Breadcrumb navigation component"
```

---

## Task 7: Create `session-table.tsx` component

**Files:**
- Create: `apps/claude-inspector/src/components/session-table.tsx`

- [ ] **Step 1: Create the session table component**

Create `apps/claude-inspector/src/components/session-table.tsx`:

```typescript
import { useState, useMemo } from 'react';

interface SessionRow {
  sessionFile: string;
  startedAt?: string;
  durationMinutes: number;
  messageCount: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  costUSD: number;
  hasPlan: boolean;
}

type SortKey = keyof Pick<
  SessionRow,
  'startedAt' | 'durationMinutes' | 'messageCount' | 'inputTokens' | 'outputTokens' | 'costUSD'
>;

interface SessionTableProps {
  sessions: SessionRow[];
  onSessionClick: (sessionFile: string) => void;
}

function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function formatDate(ts?: string): string {
  if (!ts) return '--';
  const d = new Date(ts);
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export type { SessionRow };

export function SessionTable({ sessions, onSessionClick }: SessionTableProps) {
  const [sortBy, setSortBy] = useState<SortKey>('startedAt');
  const [sortDesc, setSortDesc] = useState(true);

  const sorted = useMemo(() => {
    return [...sessions].sort((a, b) => {
      let aVal: number | string = a[sortBy] ?? '';
      let bVal: number | string = b[sortBy] ?? '';
      if (typeof aVal === 'string') {
        return sortDesc
          ? String(bVal).localeCompare(String(aVal))
          : String(aVal).localeCompare(String(bVal));
      }
      aVal = Number(aVal);
      bVal = Number(bVal);
      return sortDesc ? bVal - aVal : aVal - bVal;
    });
  }, [sessions, sortBy, sortDesc]);

  const handleSort = (key: SortKey) => {
    if (sortBy === key) {
      setSortDesc(!sortDesc);
    } else {
      setSortBy(key);
      setSortDesc(true);
    }
  };

  const SortHeader = ({ label, col }: { label: string; col: SortKey }) => (
    <th
      className="px-3 py-2 text-left text-xs font-medium text-slate-400 cursor-pointer hover:text-white transition-colors"
      onClick={() => handleSort(col)}
    >
      {label} {sortBy === col ? (sortDesc ? '↓' : '↑') : ''}
    </th>
  );

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="border-b border-slate-800">
          <tr>
            <SortHeader label="Started" col="startedAt" />
            <SortHeader label="Duration" col="durationMinutes" />
            <SortHeader label="Messages" col="messageCount" />
            <SortHeader label="Input" col="inputTokens" />
            <SortHeader label="Output" col="outputTokens" />
            <th className="px-3 py-2 text-left text-xs font-medium text-slate-400">
              Cache
            </th>
            <SortHeader label="Cost" col="costUSD" />
            <th className="px-3 py-2 text-left text-xs font-medium text-slate-400">
              Plan
            </th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((session) => (
            <tr
              key={session.sessionFile}
              className="border-b border-slate-800/50 hover:bg-slate-800/50 cursor-pointer transition-colors"
              onClick={() => onSessionClick(session.sessionFile)}
            >
              <td className="px-3 py-2.5 text-slate-300">
                {formatDate(session.startedAt)}
              </td>
              <td className="px-3 py-2.5 text-slate-400">
                {session.durationMinutes}m
              </td>
              <td className="px-3 py-2.5 text-slate-400">
                {session.messageCount}
              </td>
              <td className="px-3 py-2.5 text-blue-400 font-mono">
                {formatTokens(session.inputTokens)}
              </td>
              <td className="px-3 py-2.5 text-green-400 font-mono">
                {formatTokens(session.outputTokens)}
              </td>
              <td className="px-3 py-2.5 text-slate-500 font-mono">
                {formatTokens(session.cacheReadTokens)}
              </td>
              <td className="px-3 py-2.5 text-amber-400 font-mono">
                ${session.costUSD.toFixed(4)}
              </td>
              <td className="px-3 py-2.5">
                {session.hasPlan && (
                  <span className="px-1.5 py-0.5 bg-violet-900/50 text-violet-300 text-xs rounded">
                    Plan
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add apps/claude-inspector/src/components/session-table.tsx
git commit -m "feat: add SessionTable component with sortable columns"
```

---

## Task 8: Create `tool-call-block.tsx` and `chat-message.tsx` components

**Files:**
- Create: `apps/claude-inspector/src/components/tool-call-block.tsx`
- Create: `apps/claude-inspector/src/components/chat-message.tsx`

- [ ] **Step 1: Create the tool-call-block component**

Create `apps/claude-inspector/src/components/tool-call-block.tsx`:

```typescript
import { useState } from 'react';

interface ToolCallBlockProps {
  type: 'tool_call' | 'tool_result';
  toolName?: string;
  content: unknown;
}

export function ToolCallBlock({ type, toolName, content }: ToolCallBlockProps) {
  const [expanded, setExpanded] = useState(false);

  const label =
    type === 'tool_call'
      ? `Tool Call: ${toolName ?? 'unknown'}`
      : `Tool Result: ${toolName ?? ''}`;

  const formatted =
    typeof content === 'string'
      ? content
      : JSON.stringify(content, null, 2);

  const preview =
    formatted.length > 120 ? formatted.slice(0, 120) + '...' : formatted;

  return (
    <div className="my-1 rounded border border-slate-700 bg-slate-900/50 text-xs">
      <button
        className="w-full flex items-center justify-between px-3 py-1.5 text-left hover:bg-slate-800/50 transition-colors"
        onClick={() => setExpanded(!expanded)}
      >
        <span className={type === 'tool_call' ? 'text-cyan-400' : 'text-teal-400'}>
          {expanded ? '▼' : '▶'} {label}
        </span>
        {!expanded && (
          <span className="text-slate-600 truncate ml-2 max-w-[400px]">
            {preview}
          </span>
        )}
      </button>
      {expanded && (
        <pre className="px-3 py-2 border-t border-slate-700 overflow-x-auto text-slate-400 whitespace-pre-wrap break-words max-h-96 overflow-y-auto">
          {formatted}
        </pre>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Create the chat-message component**

Create `apps/claude-inspector/src/components/chat-message.tsx`:

```typescript
import Markdown from 'react-markdown';
import { ToolCallBlock } from './tool-call-block';
import type { SessionMessage } from '../types/ipc';

interface ChatMessageProps {
  message: SessionMessage;
}

export function ChatMessage({ message }: ChatMessageProps) {
  switch (message.type) {
    case 'user':
      return (
        <div className="flex justify-end mb-3">
          <div className="max-w-[75%] bg-blue-900/30 border border-blue-800/50 rounded-lg px-4 py-3">
            <div className="text-xs text-blue-400 mb-1">User</div>
            <div className="text-sm text-slate-200 whitespace-pre-wrap">
              {message.content}
            </div>
            <MessageMeta message={message} />
          </div>
        </div>
      );

    case 'assistant':
      return (
        <div className="flex justify-start mb-3">
          <div className="max-w-[75%] bg-slate-800/50 border border-slate-700/50 rounded-lg px-4 py-3">
            <div className="text-xs text-green-400 mb-1">Assistant</div>
            <div className="text-sm text-slate-200 prose prose-invert prose-sm max-w-none">
              <Markdown>{message.content}</Markdown>
            </div>
            <MessageMeta message={message} />
          </div>
        </div>
      );

    case 'system':
      return (
        <div className="flex justify-center mb-2">
          <div className="max-w-[85%] bg-slate-900/50 border border-slate-800 rounded px-3 py-2">
            <div className="text-xs text-slate-500 mb-1">System</div>
            <div className="text-xs text-slate-500 whitespace-pre-wrap break-words max-h-32 overflow-y-auto">
              {message.content.length > 500
                ? message.content.slice(0, 500) + '...'
                : message.content}
            </div>
          </div>
        </div>
      );

    case 'tool_call':
      return (
        <div className="mb-1 ml-4">
          <ToolCallBlock
            type="tool_call"
            toolName={message.toolName}
            content={message.toolInput}
          />
        </div>
      );

    case 'tool_result':
      return (
        <div className="mb-1 ml-4">
          <ToolCallBlock
            type="tool_result"
            toolName={message.toolName}
            content={message.toolResult ?? message.content}
          />
        </div>
      );

    default:
      return null;
  }
}

function MessageMeta({ message }: { message: SessionMessage }) {
  if (!message.usage && !message.costUSD) return null;
  return (
    <div className="flex gap-3 mt-2 text-[10px] text-slate-500">
      {message.usage && (
        <>
          <span>In: {message.usage.inputTokens.toLocaleString()}</span>
          <span>Out: {message.usage.outputTokens.toLocaleString()}</span>
          {message.usage.cacheReadTokens > 0 && (
            <span>Cache: {message.usage.cacheReadTokens.toLocaleString()}</span>
          )}
        </>
      )}
      {message.costUSD != null && message.costUSD > 0 && (
        <span>${message.costUSD.toFixed(4)}</span>
      )}
    </div>
  );
}
```

- [ ] **Step 3: Commit**

```bash
git add apps/claude-inspector/src/components/tool-call-block.tsx apps/claude-inspector/src/components/chat-message.tsx
git commit -m "feat: add ChatMessage and ToolCallBlock components for chat replay"
```

---

## Task 9: Create `project-sessions-page.tsx`

**Files:**
- Create: `apps/claude-inspector/src/pages/project-sessions-page.tsx`

- [ ] **Step 1: Create the project sessions page**

Create `apps/claude-inspector/src/pages/project-sessions-page.tsx`:

```typescript
import { useParams, useNavigate } from 'react-router';
import { useIpc } from '../hooks/use-ipc';
import { Breadcrumb } from '../components/breadcrumb';
import { SessionTable } from '../components/session-table';
import { StatCard } from '../components/stat-card';
import type { SessionRow } from '../components/session-table';
import type { TokenAnalytics } from '../types/ipc';

export function ProjectSessionsPage() {
  const { projectName } = useParams<{ projectName: string }>();
  const navigate = useNavigate();
  const { data: projects, loading: projectsLoading } = useIpc('get-projects');
  const { data: analytics, loading: analyticsLoading } = useIpc('get-token-analytics');

  const decodedName = decodeURIComponent(projectName ?? '');
  const project = projects?.find((p) => p.rawName === decodedName || p.name === decodedName);

  // Build session rows from analytics or from scanning
  const projectAnalytics = (analytics as TokenAnalytics | null)?.byProject?.find(
    (p) => p.project === project?.name
  );

  // We need per-session data — fetch it by scanning the project dir
  // For now, derive from the project's sessions + analytics totals
  const sessionRows: SessionRow[] = (project?.sessions ?? []).map((s) => ({
    sessionFile: s.sessionId,
    startedAt: s.startedAt ? new Date(s.startedAt).toISOString() : undefined,
    durationMinutes: 0,
    messageCount: s.taskCount,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    costUSD: 0,
    hasPlan: false,
  }));

  if (projectsLoading || analyticsLoading) {
    return (
      <div className="flex items-center justify-center h-full">
        <p className="text-slate-400">Loading sessions...</p>
      </div>
    );
  }

  if (!project) {
    return (
      <div className="p-6">
        <Breadcrumb segments={[{ label: 'Projects', to: '/projects' }, { label: decodedName }]} />
        <p className="text-slate-500">Project not found.</p>
      </div>
    );
  }

  const totalTokens = projectAnalytics
    ? projectAnalytics.inputTokens + projectAnalytics.outputTokens
    : 0;

  return (
    <div className="p-6 space-y-6">
      <Breadcrumb
        segments={[
          { label: 'Projects', to: '/projects' },
          { label: project.name },
        ]}
      />

      <div className="grid grid-cols-4 gap-4">
        <StatCard label="Sessions" value={project.sessionCount} color="text-blue-500" />
        <StatCard
          label="Total Tokens"
          value={totalTokens.toLocaleString()}
          color="text-violet-500"
        />
        <StatCard
          label="Cost (USD)"
          value={`$${(projectAnalytics?.costUSD ?? 0).toFixed(4)}`}
          color="text-amber-500"
        />
        <StatCard
          label="Last Activity"
          value={
            project.lastActivity
              ? new Date(project.lastActivity).toLocaleDateString()
              : '--'
          }
          color="text-green-500"
        />
      </div>

      <div className="bg-slate-900 rounded-lg p-4">
        <h2 className="text-sm font-semibold text-white mb-4">Sessions</h2>
        {sessionRows.length > 0 ? (
          <SessionTable
            sessions={sessionRows}
            onSessionClick={(sessionFile) =>
              navigate(`/projects/${encodeURIComponent(project.rawName)}/${encodeURIComponent(sessionFile)}`)
            }
          />
        ) : (
          <p className="text-slate-500 text-sm">No sessions found.</p>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add apps/claude-inspector/src/pages/project-sessions-page.tsx
git commit -m "feat: add ProjectSessionsPage with session listing and stats"
```

---

## Task 10: Create `chat-replay-page.tsx`

**Files:**
- Create: `apps/claude-inspector/src/pages/chat-replay-page.tsx`

- [ ] **Step 1: Create the chat replay page**

Create `apps/claude-inspector/src/pages/chat-replay-page.tsx`:

```typescript
import { useParams, useNavigate } from 'react-router';
import { useIpc } from '../hooks/use-ipc';
import { Breadcrumb } from '../components/breadcrumb';
import { ChatMessage } from '../components/chat-message';
import { StatCard } from '../components/stat-card';
import type { SessionDetail } from '../types/ipc';

export function ChatReplayPage() {
  const { projectName, sessionFile } = useParams<{
    projectName: string;
    sessionFile: string;
  }>();
  const navigate = useNavigate();
  const decodedProject = decodeURIComponent(projectName ?? '');
  const decodedSession = decodeURIComponent(sessionFile ?? '');

  const { data: projects } = useIpc('get-projects');
  const project = projects?.find(
    (p) => p.rawName === decodedProject || p.name === decodedProject
  );

  // Find the session's directory path
  const sessionDir = project?.sessions.find(
    (s) => s.sessionId === decodedSession
  );
  const projectPath = project
    ? `${project.path}/${decodedSession}`
    : '';

  const { data, loading, error } = useIpc('get-session-detail', {
    projectPath: project?.path ?? '',
    sessionFile: decodedSession,
  });

  const detail = data as SessionDetail | null;

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <p className="text-slate-400">Loading chat...</p>
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="p-6">
        <Breadcrumb
          segments={[
            { label: 'Projects', to: '/projects' },
            {
              label: project?.name ?? decodedProject,
              to: `/projects/${encodeURIComponent(decodedProject)}`,
            },
            { label: decodedSession },
          ]}
        />
        <p className="text-red-400 text-sm">
          {error ?? 'Session not found.'}
        </p>
      </div>
    );
  }

  const sessionLabel = detail.startedAt
    ? new Date(detail.startedAt).toLocaleString()
    : decodedSession;

  return (
    <div className="p-6 space-y-6">
      <Breadcrumb
        segments={[
          { label: 'Projects', to: '/projects' },
          {
            label: project?.name ?? decodedProject,
            to: `/projects/${encodeURIComponent(decodedProject)}`,
          },
          { label: sessionLabel },
        ]}
      />

      {/* Session summary */}
      <div className="grid grid-cols-5 gap-3">
        <StatCard
          label="Messages"
          value={detail.messageCount}
          color="text-blue-500"
        />
        <StatCard
          label="Input Tokens"
          value={detail.inputTokens.toLocaleString()}
          color="text-blue-400"
        />
        <StatCard
          label="Output Tokens"
          value={detail.outputTokens.toLocaleString()}
          color="text-green-400"
        />
        <StatCard
          label="Cache Read"
          value={detail.cacheReadTokens.toLocaleString()}
          color="text-slate-400"
        />
        <StatCard
          label="Cost (USD)"
          value={`$${detail.costUSD.toFixed(4)}`}
          color="text-amber-400"
        />
      </div>

      <div className="flex gap-3 text-xs text-slate-500">
        <span>Duration: {detail.durationMinutes}m</span>
        {detail.hasPlan && (
          <span className="px-1.5 py-0.5 bg-violet-900/50 text-violet-300 rounded">
            Plan Mode
          </span>
        )}
      </div>

      {/* Chat messages */}
      <div className="space-y-1">
        {detail.messages.map((msg, i) => (
          <ChatMessage key={i} message={msg} />
        ))}
      </div>

      {detail.messages.length === 0 && (
        <p className="text-slate-500 text-sm text-center py-8">
          No messages in this session.
        </p>
      )}

      {/* Back button */}
      <button
        onClick={() =>
          navigate(`/projects/${encodeURIComponent(decodedProject)}`)
        }
        className="text-sm text-blue-400 hover:text-blue-300 transition-colors"
      >
        Back to sessions
      </button>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add apps/claude-inspector/src/pages/chat-replay-page.tsx
git commit -m "feat: add ChatReplayPage with full message replay and stats"
```

---

## Task 11: Create Token Dashboard chart components

**Files:**
- Create: `apps/claude-inspector/src/components/period-selector.tsx`
- Create: `apps/claude-inspector/src/components/token-line-chart.tsx`
- Create: `apps/claude-inspector/src/components/project-bar-chart.tsx`
- Create: `apps/claude-inspector/src/components/token-donut-chart.tsx`

- [ ] **Step 1: Create period-selector component**

Create `apps/claude-inspector/src/components/period-selector.tsx`:

```typescript
interface PeriodSelectorProps {
  value: number | undefined; // days, undefined = all time
  onChange: (days: number | undefined) => void;
}

const OPTIONS: Array<{ label: string; days: number | undefined }> = [
  { label: '7d', days: 7 },
  { label: '30d', days: 30 },
  { label: '90d', days: 90 },
  { label: 'All', days: undefined },
];

export function PeriodSelector({ value, onChange }: PeriodSelectorProps) {
  return (
    <div className="flex gap-1">
      {OPTIONS.map((opt) => (
        <button
          key={opt.label}
          onClick={() => onChange(opt.days)}
          className={`px-3 py-1 rounded text-xs transition-colors ${
            value === opt.days
              ? 'bg-blue-600 text-white'
              : 'bg-slate-800 text-slate-400 hover:text-slate-200'
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}
```

- [ ] **Step 2: Create token-line-chart component**

Create `apps/claude-inspector/src/components/token-line-chart.tsx`:

```typescript
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import type { TokenDailyEntry } from '../types/ipc';

interface TokenLineChartProps {
  data: TokenDailyEntry[];
}

function formatK(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(0)}K`;
  return String(n);
}

export function TokenLineChart({ data }: TokenLineChartProps) {
  if (data.length === 0) {
    return (
      <p className="text-slate-500 text-sm text-center py-8">
        No data for this period.
      </p>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={300}>
      <LineChart data={data}>
        <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
        <XAxis
          dataKey="date"
          tick={{ fontSize: 11, fill: '#94a3b8' }}
          tickFormatter={(d: string) => d.slice(5)} // MM-DD
        />
        <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} tickFormatter={formatK} />
        <Tooltip
          contentStyle={{
            backgroundColor: '#1e293b',
            border: '1px solid #334155',
            borderRadius: 8,
            fontSize: 12,
          }}
          formatter={(value: number, name: string) => [
            value.toLocaleString(),
            name,
          ]}
        />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Line
          type="monotone"
          dataKey="inputTokens"
          name="Input"
          stroke="#3b82f6"
          dot={false}
          strokeWidth={2}
        />
        <Line
          type="monotone"
          dataKey="outputTokens"
          name="Output"
          stroke="#22c55e"
          dot={false}
          strokeWidth={2}
        />
        <Line
          type="monotone"
          dataKey="cacheReadTokens"
          name="Cache Read"
          stroke="#64748b"
          dot={false}
          strokeWidth={1.5}
          strokeDasharray="4 2"
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
```

- [ ] **Step 3: Create project-bar-chart component**

Create `apps/claude-inspector/src/components/project-bar-chart.tsx`:

```typescript
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import type { TokenByProject } from '../types/ipc';

interface ProjectBarChartProps {
  data: TokenByProject[];
}

export function ProjectBarChart({ data }: ProjectBarChartProps) {
  // Top 10 + aggregate "Others"
  const top10 = data.slice(0, 10);
  const rest = data.slice(10);

  const chartData = [...top10];
  if (rest.length > 0) {
    chartData.push({
      project: 'Others',
      inputTokens: rest.reduce((s, p) => s + p.inputTokens, 0),
      outputTokens: rest.reduce((s, p) => s + p.outputTokens, 0),
      costUSD: rest.reduce((s, p) => s + p.costUSD, 0),
      sessions: rest.reduce((s, p) => s + p.sessions, 0),
    });
  }

  if (chartData.length === 0) {
    return (
      <p className="text-slate-500 text-sm text-center py-8">
        No project data.
      </p>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={Math.max(250, chartData.length * 40)}>
      <BarChart data={chartData} layout="vertical" margin={{ left: 80 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
        <XAxis
          type="number"
          tick={{ fontSize: 11, fill: '#94a3b8' }}
          tickFormatter={(n: number) =>
            n >= 1_000_000
              ? `${(n / 1_000_000).toFixed(1)}M`
              : n >= 1_000
                ? `${(n / 1_000).toFixed(0)}K`
                : String(n)
          }
        />
        <YAxis
          type="category"
          dataKey="project"
          tick={{ fontSize: 11, fill: '#94a3b8' }}
          width={75}
        />
        <Tooltip
          contentStyle={{
            backgroundColor: '#1e293b',
            border: '1px solid #334155',
            borderRadius: 8,
            fontSize: 12,
          }}
          formatter={(value: number, name: string) => [
            value.toLocaleString(),
            name,
          ]}
        />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Bar dataKey="inputTokens" name="Input" fill="#3b82f6" stackId="tokens" />
        <Bar dataKey="outputTokens" name="Output" fill="#22c55e" stackId="tokens" />
      </BarChart>
    </ResponsiveContainer>
  );
}
```

- [ ] **Step 4: Create token-donut-chart component**

Create `apps/claude-inspector/src/components/token-donut-chart.tsx`:

```typescript
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts';
import type { TokenAnalyticsTotals } from '../types/ipc';

interface TokenDonutChartProps {
  totals: TokenAnalyticsTotals;
}

const COLORS = ['#3b82f6', '#22c55e', '#64748b', '#a78bfa'];

export function TokenDonutChart({ totals }: TokenDonutChartProps) {
  const data = [
    { name: 'Input', value: totals.inputTokens },
    { name: 'Output', value: totals.outputTokens },
    { name: 'Cache Read', value: totals.cacheReadTokens },
    { name: 'Cache Write', value: totals.cacheWriteTokens },
  ].filter((d) => d.value > 0);

  const total =
    totals.inputTokens +
    totals.outputTokens +
    totals.cacheReadTokens +
    totals.cacheWriteTokens;

  if (total === 0) {
    return (
      <p className="text-slate-500 text-sm text-center py-8">No token data.</p>
    );
  }

  return (
    <div className="flex items-center gap-6">
      <ResponsiveContainer width={200} height={200}>
        <PieChart>
          <Pie
            data={data}
            dataKey="value"
            cx="50%"
            cy="50%"
            innerRadius={55}
            outerRadius={85}
            paddingAngle={2}
          >
            {data.map((_, i) => (
              <Cell key={i} fill={COLORS[i % COLORS.length]} />
            ))}
          </Pie>
          <Tooltip
            contentStyle={{
              backgroundColor: '#1e293b',
              border: '1px solid #334155',
              borderRadius: 8,
              fontSize: 12,
            }}
            formatter={(value: number) => value.toLocaleString()}
          />
        </PieChart>
      </ResponsiveContainer>

      {/* Center label + legend */}
      <div className="space-y-2">
        <div className="text-lg font-bold text-white">
          {total.toLocaleString()}
          <span className="text-xs text-slate-500 ml-1">total tokens</span>
        </div>
        {data.map((d, i) => (
          <div key={d.name} className="flex items-center gap-2 text-xs">
            <div
              className="w-3 h-3 rounded-sm"
              style={{ backgroundColor: COLORS[i % COLORS.length] }}
            />
            <span className="text-slate-400">{d.name}</span>
            <span className="text-slate-300 font-mono">
              {d.value.toLocaleString()}
            </span>
            <span className="text-slate-600">
              ({((d.value / total) * 100).toFixed(1)}%)
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 5: Commit**

```bash
git add apps/claude-inspector/src/components/period-selector.tsx apps/claude-inspector/src/components/token-line-chart.tsx apps/claude-inspector/src/components/project-bar-chart.tsx apps/claude-inspector/src/components/token-donut-chart.tsx
git commit -m "feat: add Token Dashboard chart components (line, bar, donut, period selector)"
```

---

## Task 12: Create `token-dashboard-page.tsx`

**Files:**
- Create: `apps/claude-inspector/src/pages/token-dashboard-page.tsx`

- [ ] **Step 1: Create the token dashboard page**

Create `apps/claude-inspector/src/pages/token-dashboard-page.tsx`:

```typescript
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useIpc } from '../hooks/use-ipc';
import { StatCard } from '../components/stat-card';
import { PeriodSelector } from '../components/period-selector';
import { TokenLineChart } from '../components/token-line-chart';
import { ProjectBarChart } from '../components/project-bar-chart';
import { TokenDonutChart } from '../components/token-donut-chart';
import type { TokenAnalytics } from '../types/ipc';

export function TokenDashboardPage() {
  const [days, setDays] = useState<number | undefined>(30);
  const { data, loading } = useIpc('get-token-analytics', days != null ? { days } : undefined);
  const navigate = useNavigate();

  const analytics = data as TokenAnalytics | null;

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <p className="text-slate-400">Loading analytics...</p>
      </div>
    );
  }

  if (!analytics) {
    return (
      <div className="p-6">
        <p className="text-slate-500">No analytics data available.</p>
      </div>
    );
  }

  const avgTokensPerSession =
    analytics.totals.sessions > 0
      ? Math.round(
          (analytics.totals.inputTokens + analytics.totals.outputTokens) /
            analytics.totals.sessions
        )
      : 0;

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-bold text-white">Token Usage</h1>
        <PeriodSelector value={days} onChange={setDays} />
      </div>

      {/* Global stats */}
      <div className="grid grid-cols-4 gap-4">
        <StatCard
          label="Total Tokens"
          value={(
            analytics.totals.inputTokens + analytics.totals.outputTokens
          ).toLocaleString()}
          color="text-blue-500"
        />
        <StatCard
          label="Cost (USD)"
          value={`$${analytics.totals.costUSD.toFixed(4)}`}
          color="text-amber-500"
        />
        <StatCard
          label="Sessions"
          value={analytics.totals.sessions}
          color="text-violet-500"
        />
        <StatCard
          label="Avg Tokens/Session"
          value={avgTokensPerSession.toLocaleString()}
          color="text-green-500"
        />
      </div>

      {/* Temporal trend */}
      <div className="bg-slate-900 rounded-lg p-4">
        <h2 className="text-sm font-semibold text-white mb-4">
          Token Usage Over Time
        </h2>
        <TokenLineChart data={analytics.daily} />
      </div>

      {/* Two-column: bar chart + donut */}
      <div className="grid grid-cols-2 gap-4">
        <div className="bg-slate-900 rounded-lg p-4">
          <h2 className="text-sm font-semibold text-white mb-4">
            By Project
          </h2>
          <ProjectBarChart data={analytics.byProject} />
        </div>
        <div className="bg-slate-900 rounded-lg p-4">
          <h2 className="text-sm font-semibold text-white mb-4">
            Token Breakdown
          </h2>
          <TokenDonutChart totals={analytics.totals} />
        </div>
      </div>

      {/* Detailed project table */}
      <div className="bg-slate-900 rounded-lg p-4">
        <h2 className="text-sm font-semibold text-white mb-4">All Projects</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-slate-800">
              <tr>
                <th className="px-3 py-2 text-left text-xs font-medium text-slate-400">
                  Project
                </th>
                <th className="px-3 py-2 text-right text-xs font-medium text-slate-400">
                  Sessions
                </th>
                <th className="px-3 py-2 text-right text-xs font-medium text-slate-400">
                  Input
                </th>
                <th className="px-3 py-2 text-right text-xs font-medium text-slate-400">
                  Output
                </th>
                <th className="px-3 py-2 text-right text-xs font-medium text-slate-400">
                  Cost
                </th>
              </tr>
            </thead>
            <tbody>
              {analytics.byProject.map((p) => (
                <tr
                  key={p.project}
                  className="border-b border-slate-800/50 hover:bg-slate-800/50 cursor-pointer transition-colors"
                  onClick={() => {
                    // Navigate to project — need to find rawName
                    navigate(`/projects/${encodeURIComponent(p.project)}`);
                  }}
                >
                  <td className="px-3 py-2.5 text-slate-200">{p.project}</td>
                  <td className="px-3 py-2.5 text-right text-slate-400">
                    {p.sessions}
                  </td>
                  <td className="px-3 py-2.5 text-right text-blue-400 font-mono">
                    {p.inputTokens.toLocaleString()}
                  </td>
                  <td className="px-3 py-2.5 text-right text-green-400 font-mono">
                    {p.outputTokens.toLocaleString()}
                  </td>
                  <td className="px-3 py-2.5 text-right text-amber-400 font-mono">
                    ${p.costUSD.toFixed(4)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add apps/claude-inspector/src/pages/token-dashboard-page.tsx
git commit -m "feat: add TokenDashboardPage with charts and project table"
```

---

## Task 13: Update routes, sidebar, and project navigation

**Files:**
- Modify: `apps/claude-inspector/src/app/app.tsx`
- Modify: `apps/claude-inspector/src/components/layout.tsx`
- Modify: `apps/claude-inspector/src/pages/projects-page.tsx`
- Modify: `apps/claude-inspector/src/components/project-card.tsx`

- [ ] **Step 1: Update app.tsx with new routes**

Replace `apps/claude-inspector/src/app/app.tsx` entirely:

```typescript
import { BrowserRouter, Routes, Route } from 'react-router';
import { Layout } from '../components/layout';
import { TreemapPage } from '../pages/treemap-page';
import { ProjectsPage } from '../pages/projects-page';
import { ProjectSessionsPage } from '../pages/project-sessions-page';
import { ChatReplayPage } from '../pages/chat-replay-page';
import { TokenDashboardPage } from '../pages/token-dashboard-page';
import { AnatomyPage } from '../pages/anatomy-page';
import { ConfigPage } from '../pages/config-page';

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<TreemapPage />} />
          <Route path="projects" element={<ProjectsPage />} />
          <Route path="projects/:projectName" element={<ProjectSessionsPage />} />
          <Route path="projects/:projectName/:sessionFile" element={<ChatReplayPage />} />
          <Route path="tokens" element={<TokenDashboardPage />} />
          <Route path="anatomy" element={<AnatomyPage />} />
          <Route path="config" element={<ConfigPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;
```

- [ ] **Step 2: Update layout.tsx with Token Usage nav item**

In `apps/claude-inspector/src/components/layout.tsx`, replace the `NAV_ITEMS` array (lines 3-8):

```typescript
const NAV_ITEMS = [
  { to: '/', label: 'Treemap', icon: '▦' },
  { to: '/projects', label: 'Projects', icon: '◫' },
  { to: '/tokens', label: 'Token Usage', icon: '▤' },
  { to: '/anatomy', label: 'Anatomy', icon: '◉' },
  { to: '/config', label: 'Config', icon: '⚙' },
];
```

- [ ] **Step 3: Update projects-page.tsx to navigate on card click**

In `apps/claude-inspector/src/pages/projects-page.tsx`, add `useNavigate` import and pass navigation to cards.

Replace line 1:

```typescript
import { useState, useMemo } from 'react';
```

with:

```typescript
import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router';
```

Add after line 14 (inside the component, after the state declarations):

```typescript
  const navigate = useNavigate();
```

Replace the ProjectCard usage in the grid (lines 74-81):

```typescript
      <div className="grid grid-cols-3 gap-4">
        {sorted.map((project, i) => (
          <ProjectCard
            key={project.rawName}
            project={project}
            accentColor={ACCENT_COLORS[i % ACCENT_COLORS.length]}
            onClick={() => navigate(`/projects/${encodeURIComponent(project.rawName)}`)}
          />
        ))}
      </div>
```

- [ ] **Step 4: Update project-card.tsx to accept onClick prop**

Replace `apps/claude-inspector/src/components/project-card.tsx` entirely:

```typescript
import type { ProjectInfo } from '../types/ipc';
import { formatSize } from './treemap-chart';

interface ProjectCardProps {
  project: ProjectInfo;
  accentColor: string;
  onClick?: () => void;
}

function timeAgo(timestamp: number): string {
  if (!timestamp) return 'Unknown';
  const seconds = Math.floor((Date.now() - timestamp) / 1000);
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

export function ProjectCard({ project, accentColor, onClick }: ProjectCardProps) {
  return (
    <div
      className="bg-slate-900 rounded-lg p-4 cursor-pointer hover:bg-slate-800/80 transition-colors"
      style={{ borderLeft: `3px solid ${accentColor}` }}
      onClick={onClick}
    >
      <div className="flex items-start justify-between">
        <div>
          <h3 className="text-sm font-semibold text-white">{project.name}</h3>
          <p className="text-xs text-slate-500 mt-1">Last: {timeAgo(project.lastActivity)}</p>
        </div>
        <span className="text-xs text-slate-600">→</span>
      </div>
      <div className="flex gap-4 mt-3 text-xs text-slate-400">
        <span>{project.sessionCount} sessions</span>
        <span>{formatSize(project.size)}</span>
      </div>
    </div>
  );
}
```

- [ ] **Step 5: Commit**

```bash
git add apps/claude-inspector/src/app/app.tsx apps/claude-inspector/src/components/layout.tsx apps/claude-inspector/src/pages/projects-page.tsx apps/claude-inspector/src/components/project-card.tsx
git commit -m "feat: wire up routes, sidebar Token Usage item, and project drill-down navigation"
```

---

## Task 14: Build verification and smoke test

- [ ] **Step 1: Run the full build**

```bash
cd C:/Users/janderson.souza/source/CLAUDE-CONTROL && npx nx build electron
```
Expected: Build succeeds with no errors

- [ ] **Step 2: Run the dev server**

```bash
cd C:/Users/janderson.souza/source/CLAUDE-CONTROL && npm run dev
```

Manually verify:
1. Sidebar shows 5 items (Treemap, Projects, Token Usage, Anatomy, Config)
2. Projects page loads with cards that navigate on click
3. Clicking a project card opens the session table page with breadcrumb
4. Clicking a session opens the chat replay page with messages
5. Token Usage page shows charts and stats
6. Breadcrumb navigation works (back to projects, back to sessions)

- [ ] **Step 3: Final commit if any fixes needed**

```bash
git add -A
git commit -m "fix: address build/runtime issues from integration"
```
