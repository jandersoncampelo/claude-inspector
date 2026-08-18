import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

import { FileSystemService } from './services/filesystem.js';
import { JsonParserService } from './services/json-parser.js';
import { SessionParserService } from './services/session-parser.js';
import { PlanService } from './services/plan-service.js';
import { SearchService } from './services/search-service.js';

type Args = Record<string, unknown> | undefined;
type Handler = (args: Args) => unknown | Promise<unknown>;

class BodyTooLargeError extends Error {}
const MAX_BODY_BYTES = 1024 * 1024; // 1 MB

export function createHandlers(claudeDir: string): Record<string, Handler> {
  const fsService = new FileSystemService(claudeDir);
  const jsonParser = new JsonParserService(claudeDir);
  const sessionParser = new SessionParserService(claudeDir);
  const planService = new PlanService(claudeDir);
  const searchService = new SearchService(claudeDir);

  return {
    'get-projects': () => jsonParser.getProjects((dir) => fsService.getDirectorySize(dir)),
    'get-stats': () => jsonParser.getStats(),
    'get-settings': () => jsonParser.getSettings(),
    'get-session-detail': async (args) => {
      const projectPath = args?.['projectPath'] as string | undefined;
      const sessionFile = args?.['sessionFile'] as string | undefined;
      if (!projectPath || !sessionFile) return null;
      const { messages, summary } = await sessionParser.getSessionDetail(projectPath, sessionFile);
      return {
        sessionId: sessionFile.replace('.jsonl', ''),
        projectName: '',
        ...summary,
        messages,
      };
    },
    'get-project-sessions': async (args) => {
      const projectPath = args?.['projectPath'] as string | undefined;
      return projectPath ? sessionParser.getProjectSessions(projectPath) : [];
    },
    'get-token-analytics': async (args) =>
      sessionParser.getTokenAnalytics(args?.['days'] as number | undefined),
    'get-recent-sessions': async (args) =>
      sessionParser.getRecentSessions(
        args as { limit?: number; days?: number } | undefined
      ),
    'get-plans': () => planService.getPlans(),
    'get-plan-content': async (args) => {
      const planFile = args?.['planFile'] as string | undefined;
      if (!planFile) return null;
      try {
        return { content: await planService.getPlanContent(planFile) };
      } catch {
        return null;
      }
    },
    'get-claude-dir': () => ({ path: claudeDir }),
    'search': async (args) =>
      searchService.search(
        (args?.['query'] as string | undefined) ?? '',
        args?.['limit'] as number | undefined
      ),
  };
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY_BYTES) {
        reject(new BodyTooLargeError());
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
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
  const root = path.resolve(staticDir);
  const filePath = path.resolve(root, rel);

  // Never serve outside the static root.
  if (filePath !== root && !filePath.startsWith(root + path.sep)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.readFile(filePath, (err, buf) => {
    if (err) {
      // A missing asset (path has an extension) is a real 404. Only extension-less
      // navigation requests fall back to index.html for the SPA router.
      if (path.extname(rel)) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      fs.readFile(path.join(root, 'index.html'), (e2, html) => {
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

      let parsed: { args?: unknown };
      try {
        const raw = await readBody(req);
        parsed = raw ? JSON.parse(raw) : {};
      } catch (err) {
        if (err instanceof BodyTooLargeError) {
          sendJson(res, 413, { error: 'Request body too large' });
          return;
        }
        sendJson(res, 400, { error: 'Invalid JSON body' });
        return;
      }

      try {
        const result = await handler(parsed.args as Args);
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
