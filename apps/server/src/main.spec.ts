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

function postRaw(port: number, channel: string, rawBody: string): Promise<{ status: number }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port, path: `/api/${channel}`, method: 'POST', headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(rawBody) } },
      (res) => {
        res.on('data', () => undefined);
        res.on('end', () => resolve({ status: res.statusCode ?? 0 }));
      }
    );
    req.on('error', reject);
    req.write(rawBody);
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

  it('returns the claude dir path for get-claude-dir', async () => {
    const { status, body } = await post(port, 'get-claude-dir');
    expect(status).toBe(200);
    expect(body).toEqual({ path: FIXTURE });
  });

  it('400s on an unknown channel', async () => {
    const { status } = await post(port, 'nope');
    expect(status).toBe(400);
  });

  it('400s on a malformed JSON body', async () => {
    const { status } = await postRaw(port, 'get-settings', '{ not valid json');
    expect(status).toBe(400);
  });

  it('passes args through to the handler (get-plan-content, missing file -> null)', async () => {
    const { status, body } = await post(port, 'get-plan-content', { planFile: 'does-not-exist.md' });
    expect(status).toBe(200);
    expect(body).toBeNull();
  });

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

  it('returns matching search results', async () => {
    const { status, body } = await post(port, 'search', { query: 'search' });
    expect(status).toBe(200);
    expect(Array.isArray(body)).toBe(true);
    const results = body as Array<{ type: string; snippet: string; title: string; matchCount: number }>;
    expect(results.length).toBeGreaterThan(0);
    expect(results.some((r) => r.type === 'session')).toBe(true);
    expect(results.some((r) => r.type === 'plan')).toBe(true);
    const sessionResult = results.find((r) => r.type === 'session');
    expect(sessionResult!.matchCount).toBeGreaterThanOrEqual(1);
    expect(sessionResult!.title).toBe('Implement search feature');
  });

  it('returns empty array for short query', async () => {
    const { status, body } = await post(port, 'search', { query: 's' });
    expect(status).toBe(200);
    expect(body).toEqual([]);
  });
});
