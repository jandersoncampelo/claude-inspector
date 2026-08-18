# Claude Inspector Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build an Electron desktop app that visualizes the `~/.claude` directory with 4 views: Treemap, Projects Dashboard, Anatomy Map, and Config Viewer.

**Architecture:** Nx monorepo with 2 apps -- `electron` (main process, filesystem access, IPC) and `claude-inspector` (React SPA renderer). Electron reads `~/.claude` via `fs/promises` and exposes structured data to React via typed IPC channels.

**Tech Stack:** Nx 21, React 19, Electron 35, Vite, Tailwind CSS 4, Recharts, TypeScript strict, esbuild (Electron compilation), electron-builder (packaging).

**Spec:** `docs/superpowers/specs/2026-04-02-claude-inspector-design.md`

---

## File Structure

```
apps/
  electron/
    src/
      main.ts                    -- Electron main process entry
      preload.ts                 -- contextBridge IPC exposure
      services/
        filesystem.ts            -- FileSystemService (recursive dir scan, sizes)
        json-parser.ts           -- JsonParserService (settings, stats, history, projects)
      ipc/
        channels.ts              -- Channel name constants
        handlers.ts              -- IPC handler registration
    esbuild.config.mjs           -- Build config for main + preload
    project.json                 -- Nx project config
    tsconfig.json
  claude-inspector/
    src/
      main.tsx                   -- React entry (from Nx generator)
      app.tsx                    -- Root component with router
      pages/
        treemap-page.tsx         -- Treemap disk usage view
        projects-page.tsx        -- Projects dashboard view
        anatomy-page.tsx         -- Anatomy map view
        config-page.tsx          -- Config viewer view
      components/
        layout.tsx               -- App shell with sidebar navigation
        stat-card.tsx            -- Metric card (number + label)
        project-card.tsx         -- Project card with metrics
        detail-panel.tsx         -- Side panel for item details
        treemap-chart.tsx        -- Recharts Treemap wrapper
        anatomy-grid.tsx         -- Category grid for anatomy map
        config-tabs.tsx          -- Tabbed config viewer
      data/
        anatomy-descriptions.ts  -- Static descriptions for every .claude item
      hooks/
        use-ipc.ts               -- Generic IPC call hook
      types/
        ipc.ts                   -- IPC channel types + data shapes
    index.html
    project.json                 -- (from Nx generator)
    tsconfig.json
    tailwind.config.ts
```

---

## Task 1: Scaffold Nx Workspace + React App

**Files:**
- Create: `package.json`, `nx.json`, `tsconfig.base.json`, `apps/claude-inspector/**`

- [ ] **Step 1: Create Nx workspace with React monorepo preset**

Run from the **parent directory** (`C:\Users\janderson.souza\source`):

```bash
npx create-nx-workspace@latest CLAUDE-CONTROL --preset=react-monorepo --appName=claude-inspector --bundler=vite --style=tailwind --e2eTestRunner=none --unitTestRunner=none --nxCloud=skip --no-interactive
```

If the directory already exists with `docs/`, move it out first, create the workspace, then move it back:

```bash
mv CLAUDE-CONTROL/docs /tmp/claude-control-docs
rm -rf CLAUDE-CONTROL/.superpowers
npx create-nx-workspace@latest CLAUDE-CONTROL --preset=react-monorepo --appName=claude-inspector --bundler=vite --style=tailwind --e2eTestRunner=none --unitTestRunner=none --nxCloud=skip --no-interactive
mv /tmp/claude-control-docs CLAUDE-CONTROL/docs
```

- [ ] **Step 2: Verify the workspace**

```bash
cd C:\Users\janderson.souza\source\CLAUDE-CONTROL
npx nx show projects
```

Expected: `claude-inspector` listed.

```bash
npx nx show project claude-inspector --json | jq '.targets | keys'
```

Expected: `["build", "serve", "lint"]` (or similar).

- [ ] **Step 3: Verify the React app builds**

```bash
npx nx build claude-inspector
```

Expected: Build succeeds, output in `dist/apps/claude-inspector/`.

- [ ] **Step 4: Install Electron and related dependencies**

```bash
npm install --save-dev electron electron-builder concurrently esbuild
npm install recharts react-router
```

- [ ] **Step 5: Commit**

```bash
git init
echo "node_modules\ndist\n.superpowers" > .gitignore
git add .
git commit -m "feat: scaffold Nx workspace with React app (claude-inspector)"
```

---

## Task 2: Set Up Electron App Structure

**Files:**
- Create: `apps/electron/project.json`
- Create: `apps/electron/tsconfig.json`
- Create: `apps/electron/esbuild.config.mjs`
- Create: `apps/electron/src/main.ts`
- Create: `apps/electron/src/preload.ts`

- [ ] **Step 1: Create Electron project directory**

```bash
mkdir -p apps/electron/src/services apps/electron/src/ipc
```

- [ ] **Step 2: Create `apps/electron/tsconfig.json`**

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "module": "commonjs",
    "target": "ES2022",
    "outDir": "../../dist/apps/electron",
    "strict": true,
    "esModuleInterop": true,
    "resolveJsonModule": true
  },
  "include": ["src/**/*.ts"]
}
```

- [ ] **Step 3: Create `apps/electron/esbuild.config.mjs`**

```javascript
import { build } from 'esbuild';

const shared = {
  bundle: true,
  platform: 'node',
  target: 'node20',
  external: ['electron'],
  sourcemap: true,
  outdir: '../../dist/apps/electron',
};

await build({
  ...shared,
  entryPoints: ['src/main.ts'],
  outfile: '../../dist/apps/electron/main.js',
});

await build({
  ...shared,
  entryPoints: ['src/preload.ts'],
  outfile: '../../dist/apps/electron/preload.js',
});

console.log('Electron build complete');
```

- [ ] **Step 4: Create `apps/electron/src/main.ts`** (minimal shell)

```typescript
import { app, BrowserWindow } from 'electron';
import path from 'node:path';

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    title: 'Claude Inspector',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const isDev = process.env['NODE_ENV'] === 'development';

  if (isDev) {
    win.loadURL('http://localhost:4200');
    win.webContents.openDevTools();
  } else {
    win.loadFile(path.join(__dirname, '../claude-inspector/index.html'));
  }

  return win;
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  app.quit();
});
```

- [ ] **Step 5: Create `apps/electron/src/preload.ts`** (minimal shell)

```typescript
import { contextBridge } from 'electron';

contextBridge.exposeInMainWorld('api', {
  ping: () => 'pong',
});
```

- [ ] **Step 6: Create `apps/electron/project.json`**

```json
{
  "name": "electron",
  "root": "apps/electron",
  "sourceRoot": "apps/electron/src",
  "projectType": "application",
  "targets": {
    "build": {
      "executor": "nx:run-commands",
      "options": {
        "command": "node apps/electron/esbuild.config.mjs",
        "cwd": "{workspaceRoot}"
      },
      "dependsOn": ["claude-inspector:build"]
    },
    "serve": {
      "executor": "nx:run-commands",
      "options": {
        "commands": [
          "npx nx serve claude-inspector",
          "sleep 3 && NODE_ENV=development npx electron apps/electron/src/main.ts"
        ],
        "parallel": true,
        "cwd": "{workspaceRoot}"
      }
    }
  }
}
```

Note: The `serve` target uses `concurrently` is optional -- Nx `run-commands` with `parallel: true` handles it. On Windows, replace `sleep 3` with a `wait-on` or `npx wait-on http://localhost:4200` before launching Electron. We'll refine this in Task 8.

- [ ] **Step 7: Verify Electron project is recognized by Nx**

```bash
npx nx show projects
```

Expected: both `claude-inspector` and `electron` listed.

- [ ] **Step 8: Commit**

```bash
git add apps/electron/
git commit -m "feat: add Electron app structure with esbuild config"
```

---

## Task 3: TypeScript Types for IPC

**Files:**
- Create: `apps/claude-inspector/src/types/ipc.ts`
- Create: `apps/electron/src/ipc/channels.ts`

- [ ] **Step 1: Create `apps/claude-inspector/src/types/ipc.ts`**

```typescript
// ---- Data shapes returned by IPC channels ----

export interface DirNode {
  name: string;
  path: string;
  size: number;       // bytes
  isDirectory: boolean;
  children?: DirNode[];
  fileCount?: number;
}

export interface DiskUsageEntry {
  path: string;
  name: string;
  size: number;
  category: 'core' | 'extensions' | 'gsd' | 'data';
}

export interface ProjectInfo {
  name: string;           // human-readable name (decoded from C--path)
  rawName: string;        // original directory name
  path: string;
  size: number;
  sessionCount: number;
  lastActivity: number;   // unix ms timestamp
  sessions: SessionInfo[];
}

export interface SessionInfo {
  sessionId: string;
  pid?: number;
  startedAt?: number;
  cwd?: string;
  taskCount: number;
}

export interface StatsData {
  totalProjects: number;
  totalCommands: number;
  totalSessions: number;
  totalPlans: number;
  dailyActivity: DailyActivity[];
}

export interface DailyActivity {
  date: string;           // YYYY-MM-DD
  messageCount: number;
  sessionCount: number;
  toolCallCount: number;
}

export interface SettingsData {
  raw: Record<string, unknown>;
  permissions: string[];
  hooks: HookInfo[];
  plugins: PluginInfo[];
  skills: SkillInfo[];
  agents: AgentInfo[];
}

export interface HookInfo {
  event: string;
  file: string;
  command: string;
}

export interface PluginInfo {
  name: string;
  version?: string;
  size: number;
}

export interface SkillInfo {
  name: string;
  directory: string;
  description?: string;
}

export interface AgentInfo {
  name: string;
  file: string;
  role: string;
}

export interface AnatomyItem {
  name: string;
  path: string;
  category: 'core' | 'extensions' | 'gsd' | 'data';
  description: string;
  purpose: string;
  format: string;
  size: number;
  fileCount: number;
  keyFields?: string[];
  relatedItems?: string[];
}

// ---- IPC channel map (request -> response) ----

export interface IpcChannelMap {
  'get-directory-tree': DirNode;
  'get-disk-usage': DiskUsageEntry[];
  'get-projects': ProjectInfo[];
  'get-stats': StatsData;
  'get-settings': SettingsData;
  'get-anatomy': AnatomyItem[];
}

// ---- Window API exposed via preload ----

export interface ElectronApi {
  invoke<K extends keyof IpcChannelMap>(channel: K): Promise<IpcChannelMap[K]>;
  onFsChanged(callback: () => void): () => void;
}

declare global {
  interface Window {
    api: ElectronApi;
  }
}
```

- [ ] **Step 2: Create `apps/electron/src/ipc/channels.ts`**

```typescript
export const IPC_CHANNELS = {
  GET_DIRECTORY_TREE: 'get-directory-tree',
  GET_DISK_USAGE: 'get-disk-usage',
  GET_PROJECTS: 'get-projects',
  GET_STATS: 'get-stats',
  GET_SETTINGS: 'get-settings',
  GET_ANATOMY: 'get-anatomy',
  FS_CHANGED: 'fs-changed',
} as const;
```

- [ ] **Step 3: Commit**

```bash
git add apps/claude-inspector/src/types/ apps/electron/src/ipc/channels.ts
git commit -m "feat: add TypeScript types for IPC channels and data shapes"
```

---

## Task 4: FileSystemService

**Files:**
- Create: `apps/electron/src/services/filesystem.ts`

- [ ] **Step 1: Create `apps/electron/src/services/filesystem.ts`**

```typescript
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

export interface DirNode {
  name: string;
  path: string;
  size: number;
  isDirectory: boolean;
  children?: DirNode[];
  fileCount?: number;
}

export interface DiskUsageEntry {
  path: string;
  name: string;
  size: number;
  category: 'core' | 'extensions' | 'gsd' | 'data';
}

const CATEGORY_MAP: Record<string, DiskUsageEntry['category']> = {
  'settings.json': 'core',
  'history.jsonl': 'core',
  'sessions': 'core',
  '.credentials.json': 'core',
  'settings.local.json': 'core',
  'plugins': 'extensions',
  'skills': 'extensions',
  'hooks': 'extensions',
  'commands': 'extensions',
  'agents': 'gsd',
  'get-shit-done': 'gsd',
  'plans': 'gsd',
  'tasks': 'gsd',
  'todos': 'gsd',
  'projects': 'data',
  'debug': 'data',
  'telemetry': 'data',
  'file-history': 'data',
  'cache': 'data',
  'shell-snapshots': 'data',
  'backups': 'data',
  'usage-data': 'data',
  'downloads': 'data',
  'paste-cache': 'data',
  'session-env': 'data',
  'statsig': 'data',
  'chrome': 'data',
  'scratchpad': 'data',
  'scripts': 'extensions',
  'ide': 'data',
};

export class FileSystemService {
  private claudeDir: string;

  constructor(claudeDir?: string) {
    this.claudeDir = claudeDir ?? path.join(os.homedir(), '.claude');
  }

  async getDirectoryTree(dirPath?: string, depth = 3): Promise<DirNode> {
    const targetPath = dirPath ?? this.claudeDir;
    return this.scanDirectory(targetPath, depth);
  }

  async getDiskUsage(): Promise<DiskUsageEntry[]> {
    const entries = await fs.readdir(this.claudeDir, { withFileTypes: true });
    const results: DiskUsageEntry[] = [];

    for (const entry of entries) {
      const fullPath = path.join(this.claudeDir, entry.name);
      const size = entry.isDirectory()
        ? await this.getDirectorySize(fullPath)
        : (await fs.stat(fullPath)).size;

      results.push({
        path: fullPath,
        name: entry.name,
        size,
        category: CATEGORY_MAP[entry.name] ?? 'data',
      });
    }

    return results.sort((a, b) => b.size - a.size);
  }

  async getDirectorySize(dirPath: string): Promise<number> {
    let total = 0;
    try {
      const entries = await fs.readdir(dirPath, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = path.join(dirPath, entry.name);
        if (entry.isDirectory()) {
          total += await this.getDirectorySize(fullPath);
        } else {
          const stat = await fs.stat(fullPath);
          total += stat.size;
        }
      }
    } catch {
      // Permission denied or broken symlink — skip
    }
    return total;
  }

  async getFileCount(dirPath: string): Promise<number> {
    let count = 0;
    try {
      const entries = await fs.readdir(dirPath, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isDirectory()) {
          count += await this.getFileCount(path.join(dirPath, entry.name));
        } else {
          count++;
        }
      }
    } catch {
      // skip
    }
    return count;
  }

  getClaudeDir(): string {
    return this.claudeDir;
  }

  private async scanDirectory(dirPath: string, depth: number): Promise<DirNode> {
    const name = path.basename(dirPath);
    const stat = await fs.stat(dirPath);

    if (!stat.isDirectory() || depth <= 0) {
      return { name, path: dirPath, size: stat.size, isDirectory: stat.isDirectory() };
    }

    const entries = await fs.readdir(dirPath, { withFileTypes: true });
    const children: DirNode[] = [];
    let totalSize = 0;
    let fileCount = 0;

    for (const entry of entries) {
      const childPath = path.join(dirPath, entry.name);
      if (entry.isDirectory()) {
        const child = await this.scanDirectory(childPath, depth - 1);
        totalSize += child.size;
        fileCount += child.fileCount ?? 0;
        children.push(child);
      } else {
        const childStat = await fs.stat(childPath);
        totalSize += childStat.size;
        fileCount++;
        children.push({
          name: entry.name,
          path: childPath,
          size: childStat.size,
          isDirectory: false,
        });
      }
    }

    children.sort((a, b) => b.size - a.size);

    return { name, path: dirPath, size: totalSize, isDirectory: true, children, fileCount };
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add apps/electron/src/services/filesystem.ts
git commit -m "feat: add FileSystemService for recursive dir scanning"
```

---

## Task 5: JsonParserService

**Files:**
- Create: `apps/electron/src/services/json-parser.ts`

- [ ] **Step 1: Create `apps/electron/src/services/json-parser.ts`**

```typescript
import fs from 'node:fs/promises';
import path from 'node:path';
import readline from 'node:readline';
import { createReadStream } from 'node:fs';

interface RawStatsCache {
  version: number;
  lastComputed: string;
  dailyActivity: Array<{
    date: string;
    messageCount: number;
    sessionCount: number;
    toolCallCount: number;
  }>;
}

interface HistoryEntry {
  display: string;
  timestamp: number;
  project?: string;
}

export interface ProjectInfo {
  name: string;
  rawName: string;
  path: string;
  size: number;
  sessionCount: number;
  lastActivity: number;
  sessions: Array<{
    sessionId: string;
    pid?: number;
    startedAt?: number;
    cwd?: string;
    taskCount: number;
  }>;
}

export interface StatsData {
  totalProjects: number;
  totalCommands: number;
  totalSessions: number;
  totalPlans: number;
  dailyActivity: Array<{
    date: string;
    messageCount: number;
    sessionCount: number;
    toolCallCount: number;
  }>;
}

export interface SettingsData {
  raw: Record<string, unknown>;
  permissions: string[];
  hooks: Array<{ event: string; file: string; command: string }>;
  plugins: Array<{ name: string; version?: string; size: number }>;
  skills: Array<{ name: string; directory: string; description?: string }>;
  agents: Array<{ name: string; file: string; role: string }>;
}

export class JsonParserService {
  private claudeDir: string;

  constructor(claudeDir: string) {
    this.claudeDir = claudeDir;
  }

  async getStats(): Promise<StatsData> {
    const statsPath = path.join(this.claudeDir, 'stats-cache.json');
    const plansDir = path.join(this.claudeDir, 'plans');
    const projectsDir = path.join(this.claudeDir, 'projects');

    const [statsRaw, historyCount, planCount, projectCount] = await Promise.all([
      this.readJson<RawStatsCache>(statsPath),
      this.countHistoryLines(),
      this.countEntries(plansDir),
      this.countEntries(projectsDir),
    ]);

    const totalSessions = statsRaw?.dailyActivity?.reduce(
      (sum, d) => sum + d.sessionCount, 0
    ) ?? 0;

    return {
      totalProjects: projectCount,
      totalCommands: historyCount,
      totalSessions,
      totalPlans: planCount,
      dailyActivity: statsRaw?.dailyActivity ?? [],
    };
  }

  async getProjects(getSizeFn: (dir: string) => Promise<number>): Promise<ProjectInfo[]> {
    const projectsDir = path.join(this.claudeDir, 'projects');
    const tasksDir = path.join(this.claudeDir, 'tasks');

    let projectDirs: string[];
    try {
      projectDirs = await fs.readdir(projectsDir);
    } catch {
      return [];
    }

    const projects: ProjectInfo[] = [];

    for (const rawName of projectDirs) {
      const projectPath = path.join(projectsDir, rawName);
      const stat = await fs.stat(projectPath);
      if (!stat.isDirectory()) continue;

      const name = this.decodeProjectName(rawName);
      const sessionDirs = await this.getSubdirectories(projectPath);

      const sessions = [];
      let lastActivity = 0;

      for (const sessionId of sessionDirs) {
        const taskCount = await this.countTasksForSession(tasksDir, sessionId);
        const sessionMeta = await this.findSessionMeta(sessionId);

        sessions.push({
          sessionId,
          pid: sessionMeta?.pid,
          startedAt: sessionMeta?.startedAt,
          cwd: sessionMeta?.cwd,
          taskCount,
        });

        const ts = sessionMeta?.startedAt ?? 0;
        if (ts > lastActivity) lastActivity = ts;
      }

      const size = await getSizeFn(projectPath);

      projects.push({
        name,
        rawName,
        path: projectPath,
        size,
        sessionCount: sessions.length,
        lastActivity,
        sessions,
      });
    }

    return projects.sort((a, b) => b.lastActivity - a.lastActivity);
  }

  async getSettings(): Promise<SettingsData> {
    const settingsPath = path.join(this.claudeDir, 'settings.json');
    const hooksDir = path.join(this.claudeDir, 'hooks');
    const pluginsDir = path.join(this.claudeDir, 'plugins', 'cache');
    const skillsDir = path.join(this.claudeDir, 'skills');
    const agentsDir = path.join(this.claudeDir, 'agents');

    const raw = await this.readJson<Record<string, unknown>>(settingsPath) ?? {};

    const permissions = this.extractPermissions(raw);
    const hooks = await this.parseHooks(raw, hooksDir);
    const plugins = await this.parsePlugins(pluginsDir);
    const skills = await this.parseSkills(skillsDir);
    const agents = await this.parseAgents(agentsDir);

    return { raw, permissions, hooks, plugins, skills, agents };
  }

  // ---- Private helpers ----

  private async readJson<T>(filePath: string): Promise<T | null> {
    try {
      const content = await fs.readFile(filePath, 'utf-8');
      return JSON.parse(content) as T;
    } catch {
      return null;
    }
  }

  private async countHistoryLines(): Promise<number> {
    const historyPath = path.join(this.claudeDir, 'history.jsonl');
    let count = 0;
    try {
      const stream = createReadStream(historyPath, 'utf-8');
      const rl = readline.createInterface({ input: stream });
      for await (const _ of rl) {
        count++;
      }
    } catch {
      // file missing
    }
    return count;
  }

  private async countEntries(dirPath: string): Promise<number> {
    try {
      const entries = await fs.readdir(dirPath);
      return entries.length;
    } catch {
      return 0;
    }
  }

  private decodeProjectName(rawName: string): string {
    // "C--Users-janderson-souza-source-DIANA" -> "DIANA"
    const parts = rawName.replace(/^[Cc]--/, '').split('-');
    // Take the last meaningful segment (project name)
    return parts[parts.length - 1] || rawName;
  }

  private async getSubdirectories(dirPath: string): Promise<string[]> {
    try {
      const entries = await fs.readdir(dirPath, { withFileTypes: true });
      return entries.filter(e => e.isDirectory()).map(e => e.name);
    } catch {
      return [];
    }
  }

  private async countTasksForSession(tasksDir: string, sessionId: string): Promise<number> {
    const sessionTaskDir = path.join(tasksDir, sessionId);
    try {
      const files = await fs.readdir(sessionTaskDir);
      return files.filter(f => f.endsWith('.json')).length;
    } catch {
      return 0;
    }
  }

  private async findSessionMeta(
    sessionId: string
  ): Promise<{ pid?: number; startedAt?: number; cwd?: string } | null> {
    const sessionsDir = path.join(this.claudeDir, 'sessions');
    try {
      const files = await fs.readdir(sessionsDir);
      for (const file of files) {
        const content = await this.readJson<Record<string, unknown>>(
          path.join(sessionsDir, file)
        );
        if (content && content['sessionId'] === sessionId) {
          return {
            pid: content['pid'] as number | undefined,
            startedAt: content['startedAt'] as number | undefined,
            cwd: content['cwd'] as string | undefined,
          };
        }
      }
    } catch {
      // skip
    }
    return null;
  }

  private extractPermissions(settings: Record<string, unknown>): string[] {
    const perms = settings['permissions'] as Record<string, string[]> | undefined;
    if (!perms || !perms['allow']) return [];
    return perms['allow'];
  }

  private async parseHooks(
    settings: Record<string, unknown>,
    hooksDir: string
  ): Promise<SettingsData['hooks']> {
    const hooksConfig = settings['hooks'] as Record<string, unknown[]> | undefined;
    if (!hooksConfig) return [];

    const results: SettingsData['hooks'] = [];
    for (const [event, handlers] of Object.entries(hooksConfig)) {
      for (const handler of handlers as Array<Record<string, string>>) {
        results.push({
          event,
          file: handler['command'] ?? '',
          command: handler['command'] ?? '',
        });
      }
    }
    return results;
  }

  private async parsePlugins(pluginsDir: string): Promise<SettingsData['plugins']> {
    const results: SettingsData['plugins'] = [];
    try {
      const orgs = await fs.readdir(pluginsDir, { withFileTypes: true });
      for (const org of orgs) {
        if (!org.isDirectory()) continue;
        const orgPath = path.join(pluginsDir, org.name);
        const plugins = await fs.readdir(orgPath, { withFileTypes: true });
        for (const plugin of plugins) {
          if (!plugin.isDirectory()) continue;
          const pluginPath = path.join(orgPath, plugin.name);
          const versions = await fs.readdir(pluginPath);
          results.push({
            name: plugin.name,
            version: versions[versions.length - 1],
            size: 0, // will be computed by caller if needed
          });
        }
      }
    } catch {
      // skip
    }
    return results;
  }

  private async parseSkills(skillsDir: string): Promise<SettingsData['skills']> {
    const results: SettingsData['skills'] = [];
    try {
      const entries = await fs.readdir(skillsDir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        results.push({
          name: entry.name,
          directory: path.join(skillsDir, entry.name),
        });
      }
    } catch {
      // skip
    }
    return results;
  }

  private async parseAgents(agentsDir: string): Promise<SettingsData['agents']> {
    const results: SettingsData['agents'] = [];
    try {
      const files = await fs.readdir(agentsDir);
      for (const file of files) {
        if (!file.endsWith('.md')) continue;
        const role = file.replace(/\.md$/, '').replace(/^gsd-/, '');
        results.push({
          name: role,
          file: path.join(agentsDir, file),
          role,
        });
      }
    } catch {
      // skip
    }
    return results;
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add apps/electron/src/services/json-parser.ts
git commit -m "feat: add JsonParserService for parsing .claude data files"
```

---

## Task 6: IPC Handlers + Wired Preload

**Files:**
- Create: `apps/electron/src/ipc/handlers.ts`
- Modify: `apps/electron/src/preload.ts`
- Modify: `apps/electron/src/main.ts`

- [ ] **Step 1: Create `apps/electron/src/ipc/handlers.ts`**

```typescript
import { ipcMain } from 'electron';
import { IPC_CHANNELS } from './channels.js';
import { FileSystemService } from '../services/filesystem.js';
import { JsonParserService } from '../services/json-parser.js';
import { ANATOMY_DESCRIPTIONS } from '../data/anatomy-descriptions.js';

export function registerIpcHandlers(claudeDir: string): void {
  const fsService = new FileSystemService(claudeDir);
  const jsonParser = new JsonParserService(claudeDir);

  ipcMain.handle(IPC_CHANNELS.GET_DIRECTORY_TREE, async () => {
    return fsService.getDirectoryTree();
  });

  ipcMain.handle(IPC_CHANNELS.GET_DISK_USAGE, async () => {
    return fsService.getDiskUsage();
  });

  ipcMain.handle(IPC_CHANNELS.GET_PROJECTS, async () => {
    return jsonParser.getProjects((dir) => fsService.getDirectorySize(dir));
  });

  ipcMain.handle(IPC_CHANNELS.GET_STATS, async () => {
    return jsonParser.getStats();
  });

  ipcMain.handle(IPC_CHANNELS.GET_SETTINGS, async () => {
    return jsonParser.getSettings();
  });

  ipcMain.handle(IPC_CHANNELS.GET_ANATOMY, async () => {
    const diskUsage = await fsService.getDiskUsage();
    const sizeMap = new Map(diskUsage.map((e) => [e.name, e.size]));

    return ANATOMY_DESCRIPTIONS.map((item) => ({
      ...item,
      size: sizeMap.get(item.name) ?? 0,
      fileCount: 0, // computed lazily if needed
    }));
  });
}
```

- [ ] **Step 2: Create `apps/electron/src/data/anatomy-descriptions.ts`**

```bash
mkdir -p apps/electron/src/data
```

```typescript
interface AnatomyDescription {
  name: string;
  path: string;
  category: 'core' | 'extensions' | 'gsd' | 'data';
  description: string;
  purpose: string;
  format: string;
  keyFields?: string[];
  relatedItems?: string[];
}

export const ANATOMY_DESCRIPTIONS: AnatomyDescription[] = [
  // ---- Core ----
  {
    name: 'settings.json',
    path: 'settings.json',
    category: 'core',
    description: 'Main configuration file for Claude Code',
    purpose: 'Stores permissions, hooks, enabled plugins, and user preferences',
    format: 'JSON object',
    keyFields: ['permissions', 'hooks', 'plugins', 'env'],
    relatedItems: ['hooks', 'plugins'],
  },
  {
    name: 'history.jsonl',
    path: 'history.jsonl',
    category: 'core',
    description: 'Command history log',
    purpose: 'Records every command/prompt sent to Claude Code with timestamps and project context',
    format: 'JSONL (one JSON object per line)',
    keyFields: ['display', 'timestamp', 'project'],
    relatedItems: ['projects'],
  },
  {
    name: 'sessions',
    path: 'sessions/',
    category: 'core',
    description: 'Active session metadata',
    purpose: 'Tracks running Claude Code sessions with PID, session ID, working directory, and start time',
    format: 'JSON files named {pid}.json',
    keyFields: ['pid', 'sessionId', 'cwd', 'startedAt', 'kind'],
    relatedItems: ['tasks', 'projects'],
  },
  {
    name: '.credentials.json',
    path: '.credentials.json',
    category: 'core',
    description: 'Encrypted authentication credentials',
    purpose: 'Stores API keys and auth tokens for Claude Code',
    format: 'Encrypted JSON',
  },
  {
    name: 'settings.local.json',
    path: 'settings.local.json',
    category: 'core',
    description: 'Local settings override',
    purpose: 'Machine-specific settings that override settings.json',
    format: 'JSON object',
  },
  // ---- Extensions ----
  {
    name: 'plugins',
    path: 'plugins/',
    category: 'extensions',
    description: 'Installed plugins ecosystem',
    purpose: 'Contains plugin implementations, caches, and marketplace indices. Plugins extend Claude Code with new skills and tools.',
    format: 'Directory with data/, cache/, marketplaces/ subdirs',
    relatedItems: ['settings.json', 'skills'],
  },
  {
    name: 'skills',
    path: 'skills/',
    category: 'extensions',
    description: 'Custom skill implementations',
    purpose: 'User-created skills that teach Claude Code new capabilities (architecture docs, commit helpers, design systems, etc.)',
    format: 'Subdirectories, each containing skill markdown/code files',
    relatedItems: ['plugins', 'commands'],
  },
  {
    name: 'hooks',
    path: 'hooks/',
    category: 'extensions',
    description: 'Lifecycle hook scripts',
    purpose: 'JavaScript files that run at specific events: SessionStart, PreToolUse, PostToolUse. Used for guards, monitoring, and automation.',
    format: 'JS files (.js)',
    relatedItems: ['settings.json'],
  },
  {
    name: 'commands',
    path: 'commands/',
    category: 'extensions',
    description: 'CLI command definitions',
    purpose: 'Markdown files defining slash commands available in Claude Code (GSD commands like /gsd:plan-phase, /gsd:execute-phase, etc.)',
    format: 'Markdown files in commands/gsd/ subdirectory',
    relatedItems: ['get-shit-done', 'agents'],
  },
  {
    name: 'scripts',
    path: 'scripts/',
    category: 'extensions',
    description: 'Custom utility scripts',
    purpose: 'User-created scripts for automation tasks',
    format: 'Script files',
  },
  // ---- GSD Framework ----
  {
    name: 'agents',
    path: 'agents/',
    category: 'gsd',
    description: 'AI agent role definitions',
    purpose: '18 specialized agent definitions for the GSD (Get Shit Done) framework: planner, executor, debugger, verifier, etc.',
    format: 'Markdown files named gsd-{role}.md',
    relatedItems: ['get-shit-done', 'commands', 'tasks'],
  },
  {
    name: 'get-shit-done',
    path: 'get-shit-done/',
    category: 'gsd',
    description: 'GSD framework core',
    purpose: 'The Get Shit Done framework: project management with phases, milestones, and automated workflows. Contains bin/, templates/, workflows/, and references.',
    format: 'Directory with bin/ (CJS modules), templates/ (MD), workflows/ (MD)',
    relatedItems: ['agents', 'commands', 'plans', 'tasks'],
  },
  {
    name: 'plans',
    path: 'plans/',
    category: 'gsd',
    description: 'Project phase plans',
    purpose: 'Markdown files with implementation plans generated by GSD. Whimsical names (e.g., abstract-wondering-pizza.md).',
    format: 'Markdown files, 1-17 KB each',
    relatedItems: ['get-shit-done', 'tasks'],
  },
  {
    name: 'tasks',
    path: 'tasks/',
    category: 'gsd',
    description: 'Per-session task tracking',
    purpose: 'JSON task files organized by session ID. Each task has subject, description, status, and dependency chains (blocks/blockedBy).',
    format: 'Subdirs by session UUID, containing {taskId}.json files',
    keyFields: ['id', 'subject', 'status', 'blocks', 'blockedBy'],
    relatedItems: ['sessions', 'plans'],
  },
  {
    name: 'todos',
    path: 'todos/',
    category: 'gsd',
    description: 'Per-agent todo tracking',
    purpose: 'JSON arrays tracking todo items per agent/session',
    format: 'JSON files named {uuid}-agent-{uuid}.json',
    relatedItems: ['tasks', 'agents'],
  },
  // ---- Data & Cache ----
  {
    name: 'projects',
    path: 'projects/',
    category: 'data',
    description: 'Project context storage',
    purpose: 'Per-project session data. Directory names are URL-encoded paths (C--Users-...). Each contains session UUID subdirectories with subagent data.',
    format: 'Subdirs named C--{encoded-path}, each with session UUID subdirs',
    relatedItems: ['sessions', 'tasks', 'history.jsonl'],
  },
  {
    name: 'debug',
    path: 'debug/',
    category: 'data',
    description: 'Session debug logs',
    purpose: 'Text log files per session for debugging errors and issues',
    format: 'Text files named by session UUID',
  },
  {
    name: 'telemetry',
    path: 'telemetry/',
    category: 'data',
    description: 'Analytics event data',
    purpose: 'Failed telemetry events stored for retry/analysis',
    format: 'JSON files named 1p_failed_events.{sessionId}.{requestId}.json',
  },
  {
    name: 'file-history',
    path: 'file-history/',
    category: 'data',
    description: 'File revision history',
    purpose: 'Version-tracked copies of files edited by Claude Code. Supports rollback.',
    format: 'UUID subdirs containing {hash}@v{version} files',
  },
  {
    name: 'cache',
    path: 'cache/',
    category: 'data',
    description: 'General cache',
    purpose: 'Cached data like GSD changelogs and update check timestamps',
    format: 'Mixed (MD + JSON)',
  },
  {
    name: 'shell-snapshots',
    path: 'shell-snapshots/',
    category: 'data',
    description: 'Shell environment snapshots',
    purpose: 'Base64-encoded captures of shell functions and environment state for reproducibility',
    format: 'Shell files named snapshot-bash-{timestamp}-{id}.sh',
  },
  {
    name: 'backups',
    path: 'backups/',
    category: 'data',
    description: 'Configuration backups',
    purpose: 'Timestamped backups and corrupted file snapshots for recovery',
    format: 'Files named .claude.json.backup.{timestamp}',
  },
  {
    name: 'usage-data',
    path: 'usage-data/',
    category: 'data',
    description: 'Usage metrics and reports',
    purpose: 'Session-based usage metrics in facets/, session metadata, and an HTML usage report',
    format: 'JSON files + report.html',
  },
  {
    name: 'downloads',
    path: 'downloads/',
    category: 'data',
    description: 'Downloaded artifacts',
    purpose: 'Files downloaded during Claude Code sessions',
    format: 'Mixed file types',
  },
  {
    name: 'paste-cache',
    path: 'paste-cache/',
    category: 'data',
    description: 'Clipboard paste cache',
    purpose: 'Cached content from paste operations',
    format: 'Mixed',
  },
  {
    name: 'session-env',
    path: 'session-env/',
    category: 'data',
    description: 'Session environment snapshots',
    purpose: 'Environment variable state per session',
    format: 'JSON/text files',
  },
  {
    name: 'statsig',
    path: 'statsig/',
    category: 'data',
    description: 'Feature flags',
    purpose: 'Feature flag and experimentation data from Statsig',
    format: 'JSON',
  },
  {
    name: 'stats-cache.json',
    path: 'stats-cache.json',
    category: 'core',
    description: 'Usage statistics cache',
    purpose: 'Aggregated daily activity metrics: messages, sessions, tool calls per day',
    format: 'JSON with dailyActivity[] array',
    keyFields: ['version', 'lastComputed', 'dailyActivity'],
    relatedItems: ['history.jsonl', 'sessions'],
  },
];
```

- [ ] **Step 3: Update `apps/electron/src/preload.ts`** -- wire typed IPC

Replace the entire file:

```typescript
import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('api', {
  invoke: <T>(channel: string): Promise<T> => {
    const validChannels = [
      'get-directory-tree',
      'get-disk-usage',
      'get-projects',
      'get-stats',
      'get-settings',
      'get-anatomy',
    ];
    if (!validChannels.includes(channel)) {
      return Promise.reject(new Error(`Invalid IPC channel: ${channel}`));
    }
    return ipcRenderer.invoke(channel);
  },
  onFsChanged: (callback: () => void): (() => void) => {
    const handler = () => callback();
    ipcRenderer.on('fs-changed', handler);
    return () => ipcRenderer.removeListener('fs-changed', handler);
  },
});
```

- [ ] **Step 4: Update `apps/electron/src/main.ts`** -- register IPC handlers

Replace the entire file:

```typescript
import { app, BrowserWindow } from 'electron';
import path from 'node:path';
import os from 'node:os';
import { registerIpcHandlers } from './ipc/handlers.js';

const CLAUDE_DIR = path.join(os.homedir(), '.claude');

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    title: 'Claude Inspector',
    backgroundColor: '#0f172a',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const isDev = process.env['NODE_ENV'] === 'development';

  if (isDev) {
    win.loadURL('http://localhost:4200');
    win.webContents.openDevTools();
  } else {
    win.loadFile(path.join(__dirname, '../claude-inspector/index.html'));
  }

  return win;
}

app.whenReady().then(() => {
  registerIpcHandlers(CLAUDE_DIR);
  createWindow();
});

app.on('window-all-closed', () => {
  app.quit();
});
```

- [ ] **Step 5: Commit**

```bash
git add apps/electron/src/
git commit -m "feat: wire IPC handlers, preload bridge, and anatomy descriptions"
```

---

## Task 7: Dev Workflow (Vite + Electron concurrent)

**Files:**
- Modify: `apps/electron/project.json`
- Modify: `package.json` (root)

- [ ] **Step 1: Install `wait-on` for Windows-compatible dev startup**

```bash
npm install --save-dev wait-on
```

- [ ] **Step 2: Update `apps/electron/project.json` serve target**

Replace the `serve` target:

```json
{
  "name": "electron",
  "root": "apps/electron",
  "sourceRoot": "apps/electron/src",
  "projectType": "application",
  "targets": {
    "build": {
      "executor": "nx:run-commands",
      "options": {
        "command": "node apps/electron/esbuild.config.mjs",
        "cwd": "{workspaceRoot}"
      },
      "dependsOn": ["claude-inspector:build"]
    },
    "serve": {
      "executor": "nx:run-commands",
      "options": {
        "commands": [
          "npx nx serve claude-inspector",
          "npx wait-on http://localhost:4200 && cross-env NODE_ENV=development npx electron apps/electron/src/main.ts"
        ],
        "parallel": true,
        "cwd": "{workspaceRoot}"
      }
    }
  }
}
```

- [ ] **Step 3: Install `cross-env` for Windows env var support**

```bash
npm install --save-dev cross-env
```

- [ ] **Step 4: Add root convenience script in `package.json`**

Add to the `scripts` section of root `package.json`:

```json
{
  "scripts": {
    "dev": "npx nx serve electron",
    "build": "npx nx build electron"
  }
}
```

- [ ] **Step 5: Test the dev workflow**

```bash
npm run dev
```

Expected: Vite dev server starts on port 4200, then Electron window opens loading the React app. You should see the default Nx/React welcome page.

- [ ] **Step 6: Commit**

```bash
git add package.json apps/electron/project.json
git commit -m "feat: add dev workflow with concurrent Vite + Electron"
```

---

## Task 8: React App Shell (Layout + Routing + Dark Theme)

**Files:**
- Modify: `apps/claude-inspector/src/app.tsx`
- Create: `apps/claude-inspector/src/components/layout.tsx`
- Create: `apps/claude-inspector/src/pages/treemap-page.tsx` (placeholder)
- Create: `apps/claude-inspector/src/pages/projects-page.tsx` (placeholder)
- Create: `apps/claude-inspector/src/pages/anatomy-page.tsx` (placeholder)
- Create: `apps/claude-inspector/src/pages/config-page.tsx` (placeholder)
- Create: `apps/claude-inspector/src/hooks/use-ipc.ts`
- Modify: `apps/claude-inspector/index.html`

- [ ] **Step 1: Create `apps/claude-inspector/src/hooks/use-ipc.ts`**

```typescript
import { useState, useEffect } from 'react';
import type { IpcChannelMap } from '../types/ipc';

export function useIpc<K extends keyof IpcChannelMap>(channel: K) {
  const [data, setData] = useState<IpcChannelMap[K] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetch = async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await window.api.invoke(channel);
      setData(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetch();
  }, [channel]);

  return { data, loading, error, refetch: fetch };
}
```

- [ ] **Step 2: Create `apps/claude-inspector/src/components/layout.tsx`**

```tsx
import { NavLink, Outlet } from 'react-router';

const NAV_ITEMS = [
  { to: '/', label: 'Treemap', icon: '▦' },
  { to: '/projects', label: 'Projects', icon: '◫' },
  { to: '/anatomy', label: 'Anatomy', icon: '◉' },
  { to: '/config', label: 'Config', icon: '⚙' },
];

export function Layout() {
  return (
    <div className="flex h-screen bg-slate-950 text-slate-200">
      {/* Sidebar */}
      <nav className="w-56 bg-slate-900 border-r border-slate-800 flex flex-col">
        <div className="p-4 border-b border-slate-800">
          <h1 className="text-lg font-bold text-white">Claude Inspector</h1>
          <p className="text-xs text-slate-500 mt-1">~/.claude viewer</p>
        </div>
        <div className="flex-1 py-2">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex items-center gap-3 px-4 py-2.5 text-sm transition-colors ${
                  isActive
                    ? 'bg-slate-800 text-white border-l-2 border-blue-500'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 border-l-2 border-transparent'
                }`
              }
            >
              <span className="text-base">{item.icon}</span>
              {item.label}
            </NavLink>
          ))}
        </div>
        <div className="p-4 border-t border-slate-800 text-xs text-slate-600">
          v0.1.0
        </div>
      </nav>

      {/* Main content */}
      <main className="flex-1 overflow-auto">
        <Outlet />
      </main>
    </div>
  );
}
```

- [ ] **Step 3: Create placeholder pages**

Create `apps/claude-inspector/src/pages/treemap-page.tsx`:

```tsx
export function TreemapPage() {
  return (
    <div className="p-6">
      <h2 className="text-xl font-semibold text-white mb-2">Disk Usage Treemap</h2>
      <p className="text-slate-400 text-sm">Loading...</p>
    </div>
  );
}
```

Create `apps/claude-inspector/src/pages/projects-page.tsx`:

```tsx
export function ProjectsPage() {
  return (
    <div className="p-6">
      <h2 className="text-xl font-semibold text-white mb-2">Projects Dashboard</h2>
      <p className="text-slate-400 text-sm">Loading...</p>
    </div>
  );
}
```

Create `apps/claude-inspector/src/pages/anatomy-page.tsx`:

```tsx
export function AnatomyPage() {
  return (
    <div className="p-6">
      <h2 className="text-xl font-semibold text-white mb-2">Anatomy Map</h2>
      <p className="text-slate-400 text-sm">Loading...</p>
    </div>
  );
}
```

Create `apps/claude-inspector/src/pages/config-page.tsx`:

```tsx
export function ConfigPage() {
  return (
    <div className="p-6">
      <h2 className="text-xl font-semibold text-white mb-2">Config Viewer</h2>
      <p className="text-slate-400 text-sm">Loading...</p>
    </div>
  );
}
```

- [ ] **Step 4: Update `apps/claude-inspector/src/app.tsx`** with routing

Replace the entire file:

```tsx
import { BrowserRouter, Routes, Route } from 'react-router';
import { Layout } from './components/layout';
import { TreemapPage } from './pages/treemap-page';
import { ProjectsPage } from './pages/projects-page';
import { AnatomyPage } from './pages/anatomy-page';
import { ConfigPage } from './pages/config-page';

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<TreemapPage />} />
          <Route path="projects" element={<ProjectsPage />} />
          <Route path="anatomy" element={<AnatomyPage />} />
          <Route path="config" element={<ConfigPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;
```

- [ ] **Step 5: Update `apps/claude-inspector/index.html`** -- dark background

Set the body background to match:

```html
<body class="bg-slate-950">
```

- [ ] **Step 6: Verify build**

```bash
npx nx build claude-inspector
```

Expected: Build succeeds.

- [ ] **Step 7: Commit**

```bash
git add apps/claude-inspector/src/
git commit -m "feat: add app shell with sidebar navigation, routing, and dark theme"
```

---

## Task 9: Treemap View

**Files:**
- Create: `apps/claude-inspector/src/components/treemap-chart.tsx`
- Create: `apps/claude-inspector/src/components/detail-panel.tsx`
- Modify: `apps/claude-inspector/src/pages/treemap-page.tsx`

- [ ] **Step 1: Create `apps/claude-inspector/src/components/detail-panel.tsx`**

```tsx
interface DetailPanelProps {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}

export function DetailPanel({ title, subtitle, children }: DetailPanelProps) {
  return (
    <div className="w-72 bg-slate-900 border-l border-slate-800 p-4 overflow-auto">
      <h3 className="text-sm font-semibold text-white">{title}</h3>
      {subtitle && <p className="text-xs text-slate-500 mt-1">{subtitle}</p>}
      <div className="mt-4">{children}</div>
    </div>
  );
}
```

- [ ] **Step 2: Create `apps/claude-inspector/src/components/treemap-chart.tsx`**

```tsx
import { Treemap, ResponsiveContainer, Tooltip } from 'recharts';
import type { DiskUsageEntry } from '../types/ipc';

const CATEGORY_COLORS: Record<string, string> = {
  core: '#3b82f6',
  extensions: '#22c55e',
  gsd: '#f59e0b',
  data: '#a78bfa',
};

interface TreemapChartProps {
  data: DiskUsageEntry[];
  onSelect: (entry: DiskUsageEntry | null) => void;
}

function formatSize(bytes: number): string {
  if (bytes >= 1_073_741_824) return `${(bytes / 1_073_741_824).toFixed(1)} GB`;
  if (bytes >= 1_048_576) return `${(bytes / 1_048_576).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

interface TreemapContentProps {
  x: number;
  y: number;
  width: number;
  height: number;
  name: string;
  size: number;
  category: string;
}

function CustomContent({ x, y, width, height, name, size, category }: TreemapContentProps) {
  if (width < 40 || height < 30) return null;

  return (
    <g>
      <rect
        x={x}
        y={y}
        width={width}
        height={height}
        fill={CATEGORY_COLORS[category] ?? '#64748b'}
        fillOpacity={0.8}
        stroke="#0f172a"
        strokeWidth={2}
        rx={4}
        style={{ cursor: 'pointer' }}
      />
      {width > 60 && height > 40 && (
        <>
          <text
            x={x + 8}
            y={y + 20}
            fill="white"
            fontSize={12}
            fontWeight={600}
          >
            {name.length > width / 8 ? name.slice(0, Math.floor(width / 8)) + '...' : name}
          </text>
          <text x={x + 8} y={y + 36} fill="rgba(255,255,255,0.7)" fontSize={10}>
            {formatSize(size)}
          </text>
        </>
      )}
    </g>
  );
}

export function TreemapChart({ data, onSelect }: TreemapChartProps) {
  const treemapData = data.map((entry) => ({
    name: entry.name,
    size: entry.size,
    category: entry.category,
    fill: CATEGORY_COLORS[entry.category] ?? '#64748b',
  }));

  return (
    <ResponsiveContainer width="100%" height="100%">
      <Treemap
        data={treemapData}
        dataKey="size"
        aspectRatio={4 / 3}
        content={<CustomContent x={0} y={0} width={0} height={0} name="" size={0} category="" />}
        onClick={(node) => {
          if (node) {
            const entry = data.find((e) => e.name === node.name) ?? null;
            onSelect(entry);
          }
        }}
      >
        <Tooltip
          content={({ payload }) => {
            if (!payload?.[0]) return null;
            const item = payload[0].payload;
            return (
              <div className="bg-slate-800 border border-slate-700 rounded px-3 py-2 text-sm">
                <p className="text-white font-medium">{item.name}</p>
                <p className="text-slate-400">{formatSize(item.size)}</p>
              </div>
            );
          }}
        />
      </Treemap>
    </ResponsiveContainer>
  );
}

export { formatSize };
```

- [ ] **Step 3: Update `apps/claude-inspector/src/pages/treemap-page.tsx`**

Replace the entire file:

```tsx
import { useState } from 'react';
import { useIpc } from '../hooks/use-ipc';
import { TreemapChart, formatSize } from '../components/treemap-chart';
import { DetailPanel } from '../components/detail-panel';
import type { DiskUsageEntry } from '../types/ipc';

export function TreemapPage() {
  const { data, loading, error, refetch } = useIpc('get-disk-usage');
  const [selected, setSelected] = useState<DiskUsageEntry | null>(null);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <p className="text-slate-400">Scanning ~/.claude...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center h-full">
        <p className="text-red-400">Error: {error}</p>
      </div>
    );
  }

  if (!data) return null;

  const totalSize = data.reduce((sum, entry) => sum + entry.size, 0);

  return (
    <div className="flex h-full">
      <div className="flex-1 flex flex-col p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-xl font-semibold text-white">Disk Usage</h2>
            <p className="text-sm text-slate-400 mt-1">
              Total: {formatSize(totalSize)} across {data.length} items
            </p>
          </div>
          <button
            onClick={refetch}
            className="px-3 py-1.5 text-xs bg-slate-800 text-slate-300 rounded hover:bg-slate-700 transition-colors"
          >
            Refresh
          </button>
        </div>
        <div className="flex-1 min-h-0">
          <TreemapChart data={data} onSelect={setSelected} />
        </div>
        {/* Legend */}
        <div className="flex gap-4 mt-4">
          {[
            { label: 'Core', color: '#3b82f6' },
            { label: 'Extensions', color: '#22c55e' },
            { label: 'GSD', color: '#f59e0b' },
            { label: 'Data & Cache', color: '#a78bfa' },
          ].map((item) => (
            <div key={item.label} className="flex items-center gap-1.5 text-xs text-slate-400">
              <div className="w-3 h-3 rounded" style={{ backgroundColor: item.color }} />
              {item.label}
            </div>
          ))}
        </div>
      </div>

      {selected && (
        <DetailPanel
          title={selected.name}
          subtitle={`${formatSize(selected.size)} · ${((selected.size / totalSize) * 100).toFixed(1)}% of total`}
        >
          <div className="space-y-3 text-xs">
            <div>
              <span className="text-slate-500">Category:</span>{' '}
              <span className="text-slate-300 capitalize">{selected.category}</span>
            </div>
            <div>
              <span className="text-slate-500">Path:</span>{' '}
              <span className="text-slate-300 font-mono">{selected.path}</span>
            </div>
          </div>
        </DetailPanel>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Verify build**

```bash
npx nx build claude-inspector
```

- [ ] **Step 5: Commit**

```bash
git add apps/claude-inspector/src/
git commit -m "feat: implement Treemap view with Recharts and detail panel"
```

---

## Task 10: Projects Dashboard View

**Files:**
- Create: `apps/claude-inspector/src/components/stat-card.tsx`
- Create: `apps/claude-inspector/src/components/project-card.tsx`
- Modify: `apps/claude-inspector/src/pages/projects-page.tsx`

- [ ] **Step 1: Create `apps/claude-inspector/src/components/stat-card.tsx`**

```tsx
interface StatCardProps {
  label: string;
  value: string | number;
  color: string; // tailwind text color class
}

export function StatCard({ label, value, color }: StatCardProps) {
  return (
    <div className="bg-slate-900 rounded-lg p-4 text-center">
      <div className={`text-2xl font-bold ${color}`}>{value}</div>
      <div className="text-xs text-slate-500 mt-1">{label}</div>
    </div>
  );
}
```

- [ ] **Step 2: Create `apps/claude-inspector/src/components/project-card.tsx`**

```tsx
import { useState } from 'react';
import { formatSize } from './treemap-chart';
import type { ProjectInfo } from '../types/ipc';

interface ProjectCardProps {
  project: ProjectInfo;
  accentColor: string;
}

function timeAgo(timestamp: number): string {
  if (!timestamp) return 'Unknown';
  const seconds = Math.floor((Date.now() - timestamp) / 1000);
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

export function ProjectCard({ project, accentColor }: ProjectCardProps) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div
      className="bg-slate-900 rounded-lg p-4 cursor-pointer hover:bg-slate-800/80 transition-colors"
      style={{ borderLeft: `3px solid ${accentColor}` }}
      onClick={() => setExpanded(!expanded)}
    >
      <div className="flex items-start justify-between">
        <div>
          <h3 className="text-sm font-semibold text-white">{project.name}</h3>
          <p className="text-xs text-slate-500 mt-1">Last: {timeAgo(project.lastActivity)}</p>
        </div>
        <span className="text-xs text-slate-600">{expanded ? '▲' : '▼'}</span>
      </div>
      <div className="flex gap-4 mt-3 text-xs text-slate-400">
        <span>{project.sessionCount} sessions</span>
        <span>{formatSize(project.size)}</span>
      </div>

      {expanded && project.sessions.length > 0 && (
        <div className="mt-3 pt-3 border-t border-slate-800 space-y-2">
          {project.sessions.slice(0, 5).map((session) => (
            <div key={session.sessionId} className="text-xs text-slate-500">
              <span className="font-mono">{session.sessionId.slice(0, 8)}...</span>
              {session.startedAt && (
                <span className="ml-2">{new Date(session.startedAt).toLocaleDateString()}</span>
              )}
              <span className="ml-2">{session.taskCount} tasks</span>
            </div>
          ))}
          {project.sessions.length > 5 && (
            <p className="text-xs text-slate-600">+{project.sessions.length - 5} more</p>
          )}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 3: Update `apps/claude-inspector/src/pages/projects-page.tsx`**

Replace the entire file:

```tsx
import { useState, useMemo } from 'react';
import { useIpc } from '../hooks/use-ipc';
import { StatCard } from '../components/stat-card';
import { ProjectCard } from '../components/project-card';

type SortKey = 'lastActivity' | 'size' | 'sessionCount';

const ACCENT_COLORS = ['#3b82f6', '#22c55e', '#a78bfa', '#f59e0b', '#ec4899', '#06b6d4'];

export function ProjectsPage() {
  const { data: projects, loading: projectsLoading } = useIpc('get-projects');
  const { data: stats, loading: statsLoading } = useIpc('get-stats');
  const [sortBy, setSortBy] = useState<SortKey>('lastActivity');
  const [filter, setFilter] = useState('');

  const sorted = useMemo(() => {
    if (!projects) return [];
    let filtered = projects;
    if (filter) {
      const lower = filter.toLowerCase();
      filtered = projects.filter((p) => p.name.toLowerCase().includes(lower));
    }
    return [...filtered].sort((a, b) => {
      if (sortBy === 'lastActivity') return b.lastActivity - a.lastActivity;
      if (sortBy === 'size') return b.size - a.size;
      return b.sessionCount - a.sessionCount;
    });
  }, [projects, sortBy, filter]);

  if (projectsLoading || statsLoading) {
    return (
      <div className="flex items-center justify-center h-full">
        <p className="text-slate-400">Loading projects...</p>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      {/* Stats bar */}
      {stats && (
        <div className="grid grid-cols-4 gap-4">
          <StatCard label="Projects" value={stats.totalProjects} color="text-blue-500" />
          <StatCard label="Commands" value={stats.totalCommands.toLocaleString()} color="text-green-500" />
          <StatCard label="Sessions" value={stats.totalSessions} color="text-violet-500" />
          <StatCard label="Plans" value={stats.totalPlans} color="text-amber-500" />
        </div>
      )}

      {/* Controls */}
      <div className="flex items-center gap-4">
        <input
          type="text"
          placeholder="Filter projects..."
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="px-3 py-1.5 bg-slate-900 border border-slate-800 rounded text-sm text-slate-200 placeholder-slate-600 focus:outline-none focus:border-blue-500"
        />
        <div className="flex gap-1 text-xs">
          {(['lastActivity', 'size', 'sessionCount'] as const).map((key) => (
            <button
              key={key}
              onClick={() => setSortBy(key)}
              className={`px-2 py-1 rounded transition-colors ${
                sortBy === key
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              {key === 'lastActivity' ? 'Recent' : key === 'size' ? 'Size' : 'Sessions'}
            </button>
          ))}
        </div>
      </div>

      {/* Project grid */}
      <div className="grid grid-cols-3 gap-4">
        {sorted.map((project, i) => (
          <ProjectCard
            key={project.rawName}
            project={project}
            accentColor={ACCENT_COLORS[i % ACCENT_COLORS.length]}
          />
        ))}
      </div>

      {sorted.length === 0 && (
        <p className="text-slate-500 text-sm text-center py-8">No projects found.</p>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Verify build**

```bash
npx nx build claude-inspector
```

- [ ] **Step 5: Commit**

```bash
git add apps/claude-inspector/src/
git commit -m "feat: implement Projects Dashboard with stats bar, cards, sort and filter"
```

---

## Task 11: Anatomy Map View

**Files:**
- Create: `apps/claude-inspector/src/components/anatomy-grid.tsx`
- Modify: `apps/claude-inspector/src/pages/anatomy-page.tsx`

- [ ] **Step 1: Create `apps/claude-inspector/src/components/anatomy-grid.tsx`**

```tsx
import type { AnatomyItem } from '../types/ipc';

const CATEGORY_META: Record<string, { label: string; color: string; border: string; bg: string }> = {
  core: { label: 'Core', color: 'text-blue-400', border: 'border-blue-500', bg: 'bg-blue-500/10' },
  extensions: { label: 'Extensions', color: 'text-green-400', border: 'border-green-500', bg: 'bg-green-500/10' },
  gsd: { label: 'GSD Framework', color: 'text-amber-400', border: 'border-amber-500', bg: 'bg-amber-500/10' },
  data: { label: 'Data & Cache', color: 'text-violet-400', border: 'border-violet-500', bg: 'bg-violet-500/10' },
};

interface AnatomyGridProps {
  items: AnatomyItem[];
  selectedItem: AnatomyItem | null;
  onSelect: (item: AnatomyItem) => void;
  highlightedNames: string[];
}

export function AnatomyGrid({ items, selectedItem, onSelect, highlightedNames }: AnatomyGridProps) {
  const categories = ['core', 'extensions', 'gsd', 'data'] as const;

  return (
    <div className="grid grid-cols-2 gap-4">
      {categories.map((cat) => {
        const meta = CATEGORY_META[cat];
        const catItems = items.filter((i) => i.category === cat);

        return (
          <div
            key={cat}
            className={`rounded-lg border ${meta.border} ${meta.bg} p-4`}
          >
            <h3 className={`text-xs font-semibold ${meta.color} mb-3 uppercase tracking-wider`}>
              {meta.label}
            </h3>
            <div className="flex flex-wrap gap-2">
              {catItems.map((item) => {
                const isSelected = selectedItem?.name === item.name;
                const isHighlighted = highlightedNames.includes(item.name);

                return (
                  <button
                    key={item.name}
                    onClick={() => onSelect(item)}
                    className={`px-2.5 py-1.5 rounded text-xs font-mono transition-all ${
                      isSelected
                        ? `${meta.bg} ring-2 ring-offset-1 ring-offset-slate-950 ${meta.border.replace('border', 'ring')} text-white`
                        : isHighlighted
                          ? `${meta.bg} text-white border ${meta.border}`
                          : 'bg-slate-900 text-slate-400 border border-slate-800 hover:text-slate-200 hover:border-slate-600'
                    }`}
                  >
                    {item.name}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
```

- [ ] **Step 2: Update `apps/claude-inspector/src/pages/anatomy-page.tsx`**

Replace the entire file:

```tsx
import { useState, useMemo } from 'react';
import { useIpc } from '../hooks/use-ipc';
import { AnatomyGrid } from '../components/anatomy-grid';
import { DetailPanel } from '../components/detail-panel';
import { formatSize } from '../components/treemap-chart';
import type { AnatomyItem } from '../types/ipc';

export function AnatomyPage() {
  const { data, loading, error } = useIpc('get-anatomy');
  const [selected, setSelected] = useState<AnatomyItem | null>(null);

  const highlightedNames = useMemo(() => {
    if (!selected?.relatedItems) return [];
    return selected.relatedItems;
  }, [selected]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <p className="text-slate-400">Loading anatomy data...</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex items-center justify-center h-full">
        <p className="text-red-400">Error: {error ?? 'No data'}</p>
      </div>
    );
  }

  return (
    <div className="flex h-full">
      <div className="flex-1 p-6 overflow-auto">
        <h2 className="text-xl font-semibold text-white mb-2">Anatomy of ~/.claude</h2>
        <p className="text-sm text-slate-400 mb-6">
          Click any item to see what it is, why it exists, and how it relates to others.
        </p>
        <AnatomyGrid
          items={data}
          selectedItem={selected}
          onSelect={setSelected}
          highlightedNames={highlightedNames}
        />
      </div>

      {selected && (
        <DetailPanel title={selected.name} subtitle={`${selected.category} · ${formatSize(selected.size)}`}>
          <div className="space-y-4 text-xs">
            <div>
              <h4 className="text-slate-500 uppercase tracking-wider mb-1">Description</h4>
              <p className="text-slate-300 leading-relaxed">{selected.description}</p>
            </div>
            <div>
              <h4 className="text-slate-500 uppercase tracking-wider mb-1">Purpose</h4>
              <p className="text-slate-300 leading-relaxed">{selected.purpose}</p>
            </div>
            <div>
              <h4 className="text-slate-500 uppercase tracking-wider mb-1">Format</h4>
              <p className="text-slate-300 font-mono">{selected.format}</p>
            </div>
            {selected.keyFields && selected.keyFields.length > 0 && (
              <div>
                <h4 className="text-slate-500 uppercase tracking-wider mb-1">Key Fields</h4>
                <div className="flex flex-wrap gap-1">
                  {selected.keyFields.map((field) => (
                    <span key={field} className="px-2 py-0.5 bg-slate-800 rounded text-slate-300 font-mono">
                      {field}
                    </span>
                  ))}
                </div>
              </div>
            )}
            {selected.relatedItems && selected.relatedItems.length > 0 && (
              <div>
                <h4 className="text-slate-500 uppercase tracking-wider mb-1">Related</h4>
                <div className="flex flex-wrap gap-1">
                  {selected.relatedItems.map((name) => (
                    <span key={name} className="px-2 py-0.5 bg-blue-500/20 text-blue-300 rounded font-mono">
                      {name}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </DetailPanel>
      )}
    </div>
  );
}
```

- [ ] **Step 3: Verify build**

```bash
npx nx build claude-inspector
```

- [ ] **Step 4: Commit**

```bash
git add apps/claude-inspector/src/
git commit -m "feat: implement Anatomy Map with category grid and detail panel"
```

---

## Task 12: Config Viewer View

**Files:**
- Create: `apps/claude-inspector/src/components/config-tabs.tsx`
- Modify: `apps/claude-inspector/src/pages/config-page.tsx`

- [ ] **Step 1: Create `apps/claude-inspector/src/components/config-tabs.tsx`**

```tsx
import { useState } from 'react';

interface Tab {
  id: string;
  label: string;
  count?: number;
}

interface ConfigTabsProps {
  tabs: Tab[];
  activeTab: string;
  onTabChange: (tabId: string) => void;
}

export function ConfigTabs({ tabs, activeTab, onTabChange }: ConfigTabsProps) {
  return (
    <div className="w-44 flex flex-col">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          onClick={() => onTabChange(tab.id)}
          className={`text-left px-4 py-2.5 text-sm transition-colors ${
            activeTab === tab.id
              ? 'bg-green-500/10 border-l-2 border-green-500 text-green-400'
              : 'text-slate-500 hover:text-slate-300 border-l-2 border-transparent'
          }`}
        >
          {tab.label}
          {tab.count !== undefined && (
            <span className="ml-2 text-xs text-slate-600">{tab.count}</span>
          )}
        </button>
      ))}
    </div>
  );
}

// ---- Expandable JSON row ----

interface ConfigRowProps {
  label: string;
  description: string;
  badge?: { text: string; color: string };
  rawJson?: unknown;
}

export function ConfigRow({ label, description, badge, rawJson }: ConfigRowProps) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="border-b border-slate-800 py-3">
      <div
        className="flex items-center justify-between cursor-pointer"
        onClick={() => rawJson && setExpanded(!expanded)}
      >
        <div>
          <span className="text-sm text-white font-medium">{label}</span>
          <p className="text-xs text-slate-500 mt-0.5">{description}</p>
        </div>
        <div className="flex items-center gap-2">
          {badge && (
            <span
              className="text-xs px-2 py-0.5 rounded-full"
              style={{ backgroundColor: `${badge.color}22`, color: badge.color }}
            >
              {badge.text}
            </span>
          )}
          {rawJson && (
            <span className="text-xs text-slate-600">{expanded ? '▲' : '▼'}</span>
          )}
        </div>
      </div>
      {expanded && rawJson && (
        <pre className="mt-2 p-3 bg-slate-950 rounded text-xs text-slate-400 overflow-auto max-h-48 font-mono">
          {JSON.stringify(rawJson, null, 2)}
        </pre>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Update `apps/claude-inspector/src/pages/config-page.tsx`**

Replace the entire file:

```tsx
import { useState } from 'react';
import { useIpc } from '../hooks/use-ipc';
import { ConfigTabs, ConfigRow } from '../components/config-tabs';

export function ConfigPage() {
  const { data, loading, error } = useIpc('get-settings');
  const [activeTab, setActiveTab] = useState('settings');

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <p className="text-slate-400">Loading configuration...</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex items-center justify-center h-full">
        <p className="text-red-400">Error: {error ?? 'No data'}</p>
      </div>
    );
  }

  const tabs = [
    { id: 'settings', label: 'Settings', count: data.permissions.length },
    { id: 'hooks', label: 'Hooks', count: data.hooks.length },
    { id: 'plugins', label: 'Plugins', count: data.plugins.length },
    { id: 'skills', label: 'Skills', count: data.skills.length },
    { id: 'agents', label: 'Agents', count: data.agents.length },
  ];

  return (
    <div className="flex h-full">
      <ConfigTabs tabs={tabs} activeTab={activeTab} onTabChange={setActiveTab} />

      <div className="flex-1 bg-slate-900/50 p-6 overflow-auto">
        {activeTab === 'settings' && (
          <div>
            <h3 className="text-sm font-semibold text-white mb-4">settings.json</h3>
            <ConfigRow
              label="permissions"
              description={`${data.permissions.length} permission rules (allow list)`}
              badge={{ text: 'Active', color: '#22c55e' }}
              rawJson={data.permissions}
            />
            {Object.entries(data.raw)
              .filter(([key]) => key !== 'permissions' && key !== 'hooks')
              .map(([key, value]) => (
                <ConfigRow
                  key={key}
                  label={key}
                  description={typeof value === 'object' ? `${Object.keys(value as object).length} entries` : String(value)}
                  badge={{ text: 'Config', color: '#f59e0b' }}
                  rawJson={value}
                />
              ))}
          </div>
        )}

        {activeTab === 'hooks' && (
          <div>
            <h3 className="text-sm font-semibold text-white mb-4">Hooks</h3>
            {data.hooks.map((hook, i) => (
              <ConfigRow
                key={i}
                label={hook.event}
                description={hook.command}
                badge={{ text: hook.event, color: '#3b82f6' }}
              />
            ))}
          </div>
        )}

        {activeTab === 'plugins' && (
          <div>
            <h3 className="text-sm font-semibold text-white mb-4">Plugins</h3>
            {data.plugins.map((plugin) => (
              <ConfigRow
                key={plugin.name}
                label={plugin.name}
                description={`Version: ${plugin.version ?? 'unknown'}`}
                badge={{ text: 'Installed', color: '#22c55e' }}
              />
            ))}
          </div>
        )}

        {activeTab === 'skills' && (
          <div>
            <h3 className="text-sm font-semibold text-white mb-4">Skills</h3>
            {data.skills.map((skill) => (
              <ConfigRow
                key={skill.name}
                label={skill.name}
                description={skill.description ?? skill.directory}
              />
            ))}
          </div>
        )}

        {activeTab === 'agents' && (
          <div>
            <h3 className="text-sm font-semibold text-white mb-4">GSD Agents</h3>
            {data.agents.map((agent) => (
              <ConfigRow
                key={agent.name}
                label={agent.name}
                description={agent.role}
                badge={{ text: 'GSD', color: '#f59e0b' }}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Verify build**

```bash
npx nx build claude-inspector
```

- [ ] **Step 4: Commit**

```bash
git add apps/claude-inspector/src/
git commit -m "feat: implement Config Viewer with tabbed navigation and expandable JSON"
```

---

## Task 13: Electron Builder Packaging

**Files:**
- Create: `electron-builder.json`
- Modify: root `package.json`
- Modify: `apps/electron/project.json`

- [ ] **Step 1: Create `electron-builder.json` at workspace root**

```json
{
  "$schema": "https://raw.githubusercontent.com/electron-userland/electron-builder/master/packages/app-builder-lib/scheme.json",
  "appId": "com.claude-inspector.app",
  "productName": "Claude Inspector",
  "directories": {
    "output": "release"
  },
  "files": [
    "dist/apps/electron/**/*",
    "dist/apps/claude-inspector/**/*"
  ],
  "win": {
    "target": "nsis",
    "icon": null
  },
  "mac": {
    "target": "dmg"
  },
  "linux": {
    "target": "AppImage"
  }
}
```

- [ ] **Step 2: Add `main` entry to root `package.json`**

Add these fields to the root `package.json`:

```json
{
  "main": "dist/apps/electron/main.js",
  "scripts": {
    "dev": "npx nx serve electron",
    "build": "npx nx build electron",
    "package": "npx nx build electron && npx electron-builder --config electron-builder.json"
  }
}
```

- [ ] **Step 3: Add `package` target to `apps/electron/project.json`**

Add to the `targets` object:

```json
"package": {
  "executor": "nx:run-commands",
  "options": {
    "command": "npx electron-builder --config electron-builder.json",
    "cwd": "{workspaceRoot}"
  },
  "dependsOn": ["build"]
}
```

- [ ] **Step 4: Test the full build**

```bash
npx nx build electron
```

Expected: Both `dist/apps/claude-inspector/` and `dist/apps/electron/` are populated.

- [ ] **Step 5: Commit**

```bash
git add electron-builder.json package.json apps/electron/project.json
git commit -m "feat: add electron-builder packaging configuration"
```

---

## Task 14: End-to-End Smoke Test

- [ ] **Step 1: Run the full dev workflow**

```bash
npm run dev
```

Expected:
1. Vite dev server starts on `http://localhost:4200`
2. Electron window opens
3. Sidebar shows 4 navigation items
4. Treemap page loads with real data from `~/.claude`
5. Projects page shows project cards with stats
6. Anatomy page shows the 4-category grid
7. Config page shows settings with expandable JSON

- [ ] **Step 2: Fix any runtime issues**

If IPC calls fail, check:
- Preload script is loading (`window.api` exists in DevTools console)
- Channel names match between preload and handlers
- `~/.claude` path is correct for the current OS

- [ ] **Step 3: Final commit**

```bash
git add -A
git commit -m "feat: Claude Inspector v0.1.0 -- Electron app for visualizing ~/.claude"
```
