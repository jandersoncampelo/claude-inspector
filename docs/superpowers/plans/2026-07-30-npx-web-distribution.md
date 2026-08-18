# npx Web Distribution Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship Claude Inspector as `npx claude-inspector` — a zero-dependency `node:http` server that serves the existing React UI and exposes the current IPC channels as HTTP routes.

**Architecture:** A new hand-rolled Nx app `apps/server` (mirroring the existing hand-rolled `apps/electron`: `nx:run-commands` + esbuild, no generator) imports the existing Node services directly from `apps/electron/src` and bundles them. It maps each of the 11 read-only IPC channels to `POST /api/:channel` and serves the built React app for all other routes with SPA fallback. The React frontend gets a `fetch`-based `window.api` shim (2 files touched). A `bin/` launcher resolves `~/.claude`, picks an ephemeral port, starts the server, and opens the browser. Publishing emits a tiny zero-dep package to `dist/publish/`.

**Tech Stack:** Node.js (`node:http`, `node:fs`, `node:path`, `node:os`), esbuild, Vitest (node env), Nx run-commands.

---

## File Structure

**Created:**
- `apps/server/project.json` — Nx project (build/serve/test targets).
- `apps/server/tsconfig.json` — TS config (mirrors electron).
- `apps/server/esbuild.config.mjs` — bundles `src/main.ts` → `dist/apps/server/main.js`.
- `apps/server/vitest.config.mts` — Vitest, node environment.
- `apps/server/src/main.ts` — `createHandlers`, `createServer`, `start`.
- `apps/server/src/main.spec.ts` — smoke + dispatch tests against a fixture.
- `apps/server/src/__fixtures__/claude/**` — minimal `~/.claude`-like fixture.
- `bin/claude-inspector.js` — npx launcher.
- `scripts/make-publish-package.mjs` — assembles `dist/publish/`.
- `apps/claude-inspector/src/api/web-api.ts` — `fetch` shim implementing `ElectronApi`.
- `apps/claude-inspector/src/api/web-api.spec.ts` — shim unit test.

**Modified:**
- `apps/claude-inspector/src/main.tsx` — install shim before render.
- `apps/claude-inspector/vite.config.mts` — add test config if not already covering `src/**/*.spec.ts` (verify only).
- `package.json` — add `bin`, `serve:web`/`package:web` scripts, keep root `private`.
- `nx.json` / project targets — nothing global; server targets live in `apps/server/project.json`.

**Note on Nx boundaries:** `apps/server` imports from `apps/electron/src`. If `@nx/enforce-module-boundaries` lint errors on this, add an ESLint override for `apps/server` (documented in Task 8). esbuild resolves the `.js` import specifiers to the `.ts` sources exactly as the electron build already does.

---

## Task 1: Scaffold `apps/server` (build only, no logic)

**Files:**
- Create: `apps/server/project.json`
- Create: `apps/server/tsconfig.json`
- Create: `apps/server/esbuild.config.mjs`
- Create: `apps/server/src/main.ts` (temporary stub)

- [ ] **Step 1: Create the tsconfig** (mirrors `apps/electron/tsconfig.json`)

`apps/server/tsconfig.json`:
```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "module": "commonjs",
    "target": "ES2022",
    "outDir": "../../dist/apps/server",
    "strict": true,
    "esModuleInterop": true,
    "resolveJsonModule": true,
    "noEmit": true
  },
  "include": ["src/**/*.ts", "../electron/src/**/*.ts"]
}
```

- [ ] **Step 2: Create the esbuild config** (mirrors `apps/electron/esbuild.config.mjs`)

`apps/server/esbuild.config.mjs`:
```js
import { build } from 'esbuild';

await build({
  bundle: true,
  platform: 'node',
  target: 'node20',
  sourcemap: true,
  entryPoints: ['apps/server/src/main.ts'],
  outfile: 'dist/apps/server/main.js',
  format: 'cjs',
});

console.log('Server build complete');
```

- [ ] **Step 3: Create a temporary stub main.ts** (replaced in Task 2)

`apps/server/src/main.ts`:
```ts
export function start(): void {
  console.log('server stub');
}
```

- [ ] **Step 4: Create the Nx project.json**

`apps/server/project.json`:
```json
{
  "name": "server",
  "root": "apps/server",
  "sourceRoot": "apps/server/src",
  "projectType": "application",
  "targets": {
    "build": {
      "executor": "nx:run-commands",
      "options": {
        "command": "node apps/server/esbuild.config.mjs",
        "cwd": "{workspaceRoot}"
      },
      "dependsOn": ["@org/claude-inspector:build"]
    },
    "test": {
      "executor": "nx:run-commands",
      "options": {
        "command": "npx vitest run --config apps/server/vitest.config.mts",
        "cwd": "{workspaceRoot}"
      }
    }
  }
}
```

- [ ] **Step 5: Verify the build runs**

Run: `pnpm nx build server`
Expected: exits 0, prints `Server build complete`, creates `dist/apps/server/main.js`.

- [ ] **Step 6: Commit**

```bash
git add apps/server/project.json apps/server/tsconfig.json apps/server/esbuild.config.mjs apps/server/src/main.ts
git commit -m "chore: scaffold apps/server (build target)"
```

---

## Task 2: Server core — handler map + `createServer` + `start`

**Files:**
- Modify: `apps/server/src/main.ts` (replace stub)
- Create: `apps/server/vitest.config.mts`
- Create: `apps/server/src/__fixtures__/claude/projects/.keep`
- Create: `apps/server/src/main.spec.ts`

- [ ] **Step 1: Create the Vitest config (node env)**

`apps/server/vitest.config.mts`:
```ts
/// <reference types='vitest' />
import { defineConfig } from 'vite';

export default defineConfig({
  root: import.meta.dirname,
  cacheDir: '../../node_modules/.vite/server',
  test: {
    environment: 'node',
    include: ['src/**/*.spec.ts'],
    globals: true,
  },
});
```

- [ ] **Step 2: Create a minimal `~/.claude` fixture**

Create `apps/server/src/__fixtures__/claude/settings.json`:
```json
{ "permissions": { "allow": [] }, "hooks": {} }
```
Create empty dir marker `apps/server/src/__fixtures__/claude/projects/.keep` (empty file).
Create `apps/server/src/__fixtures__/claude/plans/.keep` (empty file).

- [ ] **Step 3: Write the failing test**

`apps/server/src/main.spec.ts`:
```ts
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import http from 'node:http';
import path from 'node:path';
import { createServer } from './main';

const FIXTURE = path.join(import.meta.dirname, '__fixtures__', 'claude');

function post(port: number, channel: string, args?: unknown): Promise<{ status: number; body: unknown }> {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify({ args });
    const req = http.request(
      { host: '127.0.0.1', port, path: `/api/${channel}`, method: 'POST', headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) } },
      (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body: data ? JSON.parse(data) : null }));
      }
    );
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

describe('createServer', () => {
  let server: http.Server;
  let port: number;

  beforeAll(async () => {
    server = createServer(FIXTURE, path.join(import.meta.dirname, '__fixtures__'));
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    port = (server.address() as { port: number }).port;
  });

  afterAll(() => new Promise<void>((r) => server.close(() => r())));

  it('returns settings for get-settings', async () => {
    const { status, body } = await post(port, 'get-settings');
    expect(status).toBe(200);
    expect(body).toHaveProperty('permissions');
  });

  it('returns an array for get-projects', async () => {
    const { status, body } = await post(port, 'get-projects');
    expect(status).toBe(200);
    expect(Array.isArray(body)).toBe(true);
  });

  it('400s on an unknown channel', async () => {
    const { status } = await post(port, 'nope');
    expect(status).toBe(400);
  });
});
```

- [ ] **Step 4: Run the test to verify it fails**

Run: `pnpm nx test server`
Expected: FAIL — `createServer` is not exported from `./main`.

- [ ] **Step 5: Implement `main.ts`**

Replace `apps/server/src/main.ts` with:
```ts
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

import { FileSystemService } from '../../electron/src/services/filesystem.js';
import { JsonParserService } from '../../electron/src/services/json-parser.js';
import { SessionParserService } from '../../electron/src/services/session-parser.js';
import { PlanService } from '../../electron/src/services/plan-service.js';
import { ANATOMY_DESCRIPTIONS } from '../../electron/src/data/anatomy-descriptions.js';

type Args = Record<string, any> | undefined;
type Handler = (args: Args) => unknown | Promise<unknown>;

export function createHandlers(claudeDir: string): Record<string, Handler> {
  const fsService = new FileSystemService(claudeDir);
  const jsonParser = new JsonParserService(claudeDir);
  const sessionParser = new SessionParserService(claudeDir);
  const planService = new PlanService(claudeDir);

  return {
    'get-directory-tree': () => fsService.getDirectoryTree(),
    'get-disk-usage': () => fsService.getDiskUsage(),
    'get-projects': () => jsonParser.getProjects((dir) => fsService.getDirectorySize(dir)),
    'get-stats': () => jsonParser.getStats(),
    'get-settings': () => jsonParser.getSettings(),
    'get-anatomy': async () => {
      const diskUsage = await fsService.getDiskUsage();
      const sizeMap = new Map(diskUsage.map((e) => [e.name, e.size]));
      return Promise.all(
        ANATOMY_DESCRIPTIONS.map(async (item) => ({
          ...item,
          size: sizeMap.get(item.name) ?? 0,
          fileCount: await fsService.getFileCount(path.join(claudeDir, item.path)),
        }))
      );
    },
    'get-session-detail': async (args) => {
      if (!args?.['projectPath'] || !args?.['sessionFile']) return null;
      const { messages, summary } = await sessionParser.getSessionDetail(
        args['projectPath'],
        args['sessionFile']
      );
      return {
        sessionId: String(args['sessionFile']).replace('.jsonl', ''),
        projectName: '',
        ...summary,
        messages,
      };
    },
    'get-project-sessions': async (args) =>
      args?.['projectPath'] ? sessionParser.getProjectSessions(args['projectPath']) : [],
    'get-token-analytics': async (args) => sessionParser.getTokenAnalytics(args?.['days']),
    'get-plans': () => planService.getPlans(),
    'get-plan-content': async (args) => {
      if (!args?.['planFile']) return null;
      try {
        return { content: await planService.getPlanContent(args['planFile']) };
      } catch {
        return null;
      }
    },
  };
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => (data += c));
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(payload);
}

function serveStatic(res: http.ServerResponse, staticDir: string, urlPath: string): void {
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const safe = path.normalize(rel).replace(/^(\.\.[/\\])+/, '');
  const filePath = path.join(staticDir, safe);
  fs.readFile(filePath, (err, buf) => {
    if (err) {
      // SPA fallback
      fs.readFile(path.join(staticDir, 'index.html'), (e2, html) => {
        if (e2) {
          res.writeHead(404);
          res.end('Not found');
          return;
        }
        res.writeHead(200, { 'content-type': MIME['.html'] });
        res.end(html);
      });
      return;
    }
    res.writeHead(200, { 'content-type': MIME[path.extname(filePath)] ?? 'application/octet-stream' });
    res.end(buf);
  });
}

export function createServer(
  claudeDir: string = path.join(os.homedir(), '.claude'),
  staticDir: string = path.join(__dirname, 'claude-inspector')
): http.Server {
  const handlers = createHandlers(claudeDir);

  return http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');

    if (url.pathname.startsWith('/api/')) {
      const channel = url.pathname.slice('/api/'.length);
      const handler = handlers[channel];
      if (!handler) {
        sendJson(res, 400, { error: `Unknown channel: ${channel}` });
        return;
      }
      try {
        const raw = await readBody(req);
        const parsed = raw ? JSON.parse(raw) : {};
        const result = await handler(parsed.args);
        sendJson(res, 200, result);
      } catch (err) {
        sendJson(res, 500, { error: err instanceof Error ? err.message : 'Unknown error' });
      }
      return;
    }

    serveStatic(res, staticDir, url.pathname);
  });
}

export function start(opts: { port?: number; claudeDir?: string; staticDir?: string } = {}): Promise<{ url: string; server: http.Server }> {
  const server = createServer(opts.claudeDir, opts.staticDir);
  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(opts.port ?? 0, '127.0.0.1', () => {
      const port = (server.address() as { port: number }).port;
      resolve({ url: `http://localhost:${port}`, server });
    });
  });
}
```

- [ ] **Step 6: Run the tests to verify they pass**

Run: `pnpm nx test server`
Expected: PASS (3 tests).

- [ ] **Step 7: Verify the build still bundles**

Run: `pnpm nx build server`
Expected: exits 0, `dist/apps/server/main.js` regenerated.

- [ ] **Step 8: Commit**

```bash
git add apps/server/src/main.ts apps/server/src/main.spec.ts apps/server/vitest.config.mts apps/server/src/__fixtures__
git commit -m "feat(server): add node:http server with IPC channel dispatch"
```

---

## Task 3: Frontend `window.api` shim

**Files:**
- Create: `apps/claude-inspector/src/api/web-api.ts`
- Create: `apps/claude-inspector/src/api/web-api.spec.ts`
- Modify: `apps/claude-inspector/src/main.tsx`

- [ ] **Step 1: Write the failing test**

`apps/claude-inspector/src/api/web-api.spec.ts`:
```ts
import { describe, it, expect, vi, afterEach } from 'vitest';
import { webApi } from './web-api';

afterEach(() => vi.restoreAllMocks());

describe('webApi.invoke', () => {
  it('POSTs to /api/:channel with args and returns parsed json', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [{ name: 'p' }],
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await webApi.invoke('get-projects' as never, { days: 7 });

    expect(fetchMock).toHaveBeenCalledWith('/api/get-projects', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ args: { days: 7 } }),
    });
    expect(result).toEqual([{ name: 'p' }]);
  });

  it('throws with the server error message on non-ok', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ error: 'boom' }),
    }));
    await expect(webApi.invoke('get-stats' as never)).rejects.toThrow('boom');
  });
});

describe('webApi.onFsChanged', () => {
  it('returns a no-op unsubscribe', () => {
    const off = webApi.onFsChanged(() => undefined);
    expect(typeof off).toBe('function');
    expect(() => off()).not.toThrow();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm nx test @org/claude-inspector`
Expected: FAIL — cannot resolve `./web-api`.

- [ ] **Step 3: Implement the shim**

`apps/claude-inspector/src/api/web-api.ts`:
```ts
import type { ElectronApi, IpcChannelMap } from '../types/ipc';

export const webApi: ElectronApi = {
  async invoke<K extends keyof IpcChannelMap>(channel: K, args?: unknown): Promise<IpcChannelMap[K]> {
    const res = await fetch(`/api/${channel}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ args }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
      throw new Error((body as { error?: string }).error ?? `HTTP ${res.status}`);
    }
    return res.json() as Promise<IpcChannelMap[K]>;
  },
  onFsChanged(): () => void {
    // No live reload in the web build (YAGNI). Hook left for a future SSE stream.
    return () => undefined;
  },
};
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm nx test @org/claude-inspector`
Expected: PASS.

- [ ] **Step 5: Install the shim in `main.tsx`**

Modify `apps/claude-inspector/src/main.tsx` — add the shim install between imports and `createRoot`:
```tsx
import { StrictMode } from 'react';
import * as ReactDOM from 'react-dom/client';
import App from './app/app';
import { webApi } from './api/web-api';

if (!window.api) {
  window.api = webApi;
}

const root = ReactDOM.createRoot(
  document.getElementById('root') as HTMLElement
);

root.render(
  <StrictMode>
    <App />
  </StrictMode>
);
```

- [ ] **Step 6: Verify the frontend still builds**

Run: `pnpm nx build @org/claude-inspector`
Expected: exits 0, `dist/apps/claude-inspector/index.html` present.

- [ ] **Step 7: Commit**

```bash
git add apps/claude-inspector/src/api apps/claude-inspector/src/main.tsx
git commit -m "feat(web): add fetch-based window.api shim"
```

---

## Task 4: End-to-end smoke — server serves API + built UI

**Files:**
- Modify: `apps/server/src/main.spec.ts` (add a static-serving test)

- [ ] **Step 1: Add a failing static-serving test**

Append to the `describe('createServer', ...)` block in `apps/server/src/main.spec.ts`:
```ts
  it('serves index.html on a non-api route (SPA fallback)', async () => {
    const body: string = await new Promise((resolve, reject) => {
      http.get({ host: '127.0.0.1', port, path: '/some/spa/route' }, (res) => {
        let d = '';
        res.on('data', (c) => (d += c));
        res.on('end', () => resolve(d));
      }).on('error', reject);
    });
    expect(body).toContain('<!DOCTYPE html>');
  });
```

Add an `index.html` to the static fixture root used by the test. Update the `createServer` call in `beforeAll` to point `staticDir` at a fixture that contains an `index.html`:
Create `apps/server/src/__fixtures__/index.html`:
```html
<!DOCTYPE html><html><head><title>fixture</title></head><body><div id="root"></div></body></html>
```

- [ ] **Step 2: Run the test to verify it fails then passes**

Run: `pnpm nx test server`
Expected: PASS (server already implements SPA fallback from Task 2; this locks the behavior).

- [ ] **Step 3: Commit**

```bash
git add apps/server/src/main.spec.ts apps/server/src/__fixtures__/index.html
git commit -m "test(server): cover SPA fallback for non-api routes"
```

---

## Task 5: `bin/claude-inspector.js` launcher

**Files:**
- Create: `bin/claude-inspector.js`
- Modify: `package.json` (add `bin`)

- [ ] **Step 1: Write the launcher**

`bin/claude-inspector.js`:
```js
#!/usr/bin/env node
'use strict';

const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');

function parseArgs(argv) {
  const opts = { open: true, port: undefined, dir: process.env.CLAUDE_DIR };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--no-open') opts.open = false;
    else if (a === '--port') opts.port = Number(argv[++i]);
    else if (a === '--dir') opts.dir = argv[++i];
    else if (a === '--help' || a === '-h') opts.help = true;
  }
  return opts;
}

function openBrowser(url) {
  const cmd =
    process.platform === 'win32' ? 'cmd' :
    process.platform === 'darwin' ? 'open' : 'xdg-open';
  const args = process.platform === 'win32' ? ['/c', 'start', '""', url] : [url];
  try {
    spawn(cmd, args, { stdio: 'ignore', detached: true }).unref();
  } catch {
    // ignore — URL is printed regardless
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log('Usage: claude-inspector [--port <n>] [--dir <path>] [--no-open]');
    return;
  }

  // main.js sits next to a bundled `claude-inspector/` static dir in the published package.
  const { start } = require(path.join(__dirname, '..', 'server', 'main.js'));
  const staticDir = path.join(__dirname, '..', 'server', 'claude-inspector');
  const claudeDir = opts.dir || path.join(os.homedir(), '.claude');

  try {
    const { url } = await start({ port: opts.port, claudeDir, staticDir });
    console.log(`\n  Claude Inspector running at ${url}`);
    console.log(`  Inspecting: ${claudeDir}\n`);
    if (opts.open) openBrowser(url);
  } catch (err) {
    if (err && err.code === 'EADDRINUSE') {
      console.error(`Port ${opts.port} is already in use. Try a different --port or omit it for an automatic port.`);
      process.exit(1);
    }
    throw err;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
```

> **Path note:** the launcher resolves `../server/main.js` and `../server/claude-inspector` because Task 6 assembles the publish package as `dist/publish/{bin,server/main.js,server/claude-inspector}`. When run from the repo (dev), use `node bin/claude-inspector.js` only after Task 6's `package:web` has populated `dist/publish` — dev iteration uses `pnpm nx serve @org/claude-inspector` + a running server instead.

- [ ] **Step 2: Register the `bin` in `package.json`**

Add to the root `package.json` (keep `"private": true`):
```json
  "bin": {
    "claude-inspector": "bin/claude-inspector.js"
  },
```

- [ ] **Step 3: Commit**

```bash
git add bin/claude-inspector.js package.json
git commit -m "feat(cli): add npx launcher with port/dir/open flags"
```

---

## Task 6: Publish packaging (`dist/publish/`)

**Files:**
- Create: `scripts/make-publish-package.mjs`
- Modify: `apps/server/project.json` (add `package` target)
- Modify: `package.json` (add `package:web` script)

- [ ] **Step 1: Write the assembler script**

`scripts/make-publish-package.mjs`:
```js
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const out = path.join(root, 'dist', 'publish');
const rootPkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'server'), { recursive: true });
fs.mkdirSync(path.join(out, 'bin'), { recursive: true });

// Server bundle
fs.copyFileSync(path.join(root, 'dist/apps/server/main.js'), path.join(out, 'server/main.js'));

// Built React static assets
fs.cpSync(
  path.join(root, 'dist/apps/claude-inspector'),
  path.join(out, 'server/claude-inspector'),
  { recursive: true }
);

// Launcher
fs.copyFileSync(path.join(root, 'bin/claude-inspector.js'), path.join(out, 'bin/claude-inspector.js'));

// Minimal publishable package.json (zero runtime deps)
const pkg = {
  name: 'claude-inspector',
  version: rootPkg.version === '0.0.0' ? '0.1.0' : rootPkg.version,
  description: 'Inspect your ~/.claude directory in the browser',
  license: rootPkg.license ?? 'MIT',
  bin: { 'claude-inspector': 'bin/claude-inspector.js' },
  files: ['bin/', 'server/'],
  engines: { node: '>=20' },
  type: 'commonjs',
};
fs.writeFileSync(path.join(out, 'package.json'), JSON.stringify(pkg, null, 2));

// Ensure the launcher is executable on POSIX
try { fs.chmodSync(path.join(out, 'bin/claude-inspector.js'), 0o755); } catch { /* windows */ }

console.log('Publish package assembled at dist/publish');
```

- [ ] **Step 2: Add the `package` target to `apps/server/project.json`**

Add under `targets`:
```json
    "package": {
      "executor": "nx:run-commands",
      "options": {
        "command": "node scripts/make-publish-package.mjs",
        "cwd": "{workspaceRoot}"
      },
      "dependsOn": ["build"]
    }
```

- [ ] **Step 3: Add a root convenience script**

Add to root `package.json` `scripts`:
```json
    "package:web": "npx nx package server"
```

- [ ] **Step 4: Verify the publish package assembles**

Run: `pnpm nx package server`
Expected: exits 0; `dist/publish/` contains `package.json`, `bin/claude-inspector.js`, `server/main.js`, `server/claude-inspector/index.html`.

- [ ] **Step 5: End-to-end verify the assembled package**

Run:
```bash
node dist/publish/bin/claude-inspector.js --no-open --port 4318 &
sleep 2
curl -s -X POST http://localhost:4318/api/get-settings | head -c 200
curl -s http://localhost:4318/ | grep -o '<!DOCTYPE html>'
kill %1
```
Expected: the `get-settings` call returns JSON with a `permissions` field; the root returns `<!DOCTYPE html>`.

- [ ] **Step 6: Commit**

```bash
git add scripts/make-publish-package.mjs apps/server/project.json package.json
git commit -m "feat(build): assemble zero-dep publish package for npx"
```

---

## Task 7: Docs + dev script

**Files:**
- Modify: `README.md` (or create if absent) — usage section
- Modify: `package.json` — add `serve:web` for local dev

- [ ] **Step 1: Add a dev script that runs the server against the built UI**

Add to root `package.json` `scripts`:
```json
    "serve:web": "npx nx build @org/claude-inspector && node -e \"require('./dist/apps/server/main.js')\" || true"
```
> This is a convenience only; primary dev flow stays `pnpm nx serve @org/claude-inspector`. If the one-liner proves awkward, replace it with a 3-line `scripts/dev-web.mjs` that imports `start` from `dist/apps/server/main.js` and points `staticDir` at `dist/apps/claude-inspector`. (Build server first with `pnpm nx build server`.)

- [ ] **Step 2: Add a Usage section to README.md**

Add:
```markdown
## Usage

Run without installing:

    npx claude-inspector

Flags:
- `--port <n>` — use a fixed port (default: automatic)
- `--dir <path>` — inspect a different Claude directory (default: `~/.claude`)
- `--no-open` — don't open the browser automatically
```

- [ ] **Step 3: Commit**

```bash
git add README.md package.json
git commit -m "docs: document npx usage"
```

---

## Task 8: Nx lint boundary + full verification

**Files:**
- Modify: ESLint config for `apps/server` (only if lint fails)

- [ ] **Step 1: Run lint on the server project**

Run: `pnpm nx lint server`
Expected: if it errors on `@nx/enforce-module-boundaries` for the `apps/electron/src` import, proceed to Step 2; otherwise skip to Step 3.

- [ ] **Step 2: Add a boundary override (only if Step 1 failed)**

In `apps/server`'s ESLint config (create `apps/server/eslint.config.mjs` mirroring a sibling app's config), disable the rule for this app:
```js
// apps/server/eslint.config.mjs
import baseConfig from '../../eslint.config.mjs';

export default [
  ...baseConfig,
  {
    files: ['**/*.ts'],
    rules: {
      '@nx/enforce-module-boundaries': 'off',
    },
  },
];
```
Re-run: `pnpm nx lint server` → expected PASS.

- [ ] **Step 3: Full verification sweep**

Run in order:
```bash
pnpm nx build server
pnpm nx test server
pnpm nx test @org/claude-inspector
pnpm nx package server
```
Expected: all exit 0.

- [ ] **Step 4: Manual browser check**

Run: `node dist/publish/bin/claude-inspector.js` (no flags)
Expected: server starts, browser opens, the dashboard loads real data from your `~/.claude`. Click through Projects, Anatomy, Token dashboard, Plans — each page loads without console errors.

- [ ] **Step 5: Commit any lint config**

```bash
git add apps/server/eslint.config.mjs
git commit -m "chore(server): relax module boundary for direct service import"
```

---

## Self-Review Notes

- **Spec coverage:** §Arch → Tasks 1–2; §Reuso serviços → Task 2 (direct import) + Task 8 (boundary); §Servidor HTTP → Task 2; §Shim frontend → Task 3; §onFsChanged no-op → Task 3; §Empacotamento → Tasks 5–6; §Erros → Task 2 (400/500/SPA); §Testes → Tasks 2–4. All spec sections mapped.
- **Type consistency:** `createServer(claudeDir, staticDir)`, `start({ port, claudeDir, staticDir })`, `createHandlers(claudeDir)`, `webApi.invoke/onFsChanged` used identically across tasks. Channel strings match `IPC_CHANNELS` exactly.
- **Fixtures:** the server tests do not depend on a real `~/.claude`; they point `claudeDir` at `src/__fixtures__/claude`.
