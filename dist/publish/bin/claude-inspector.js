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
    const child = spawn(cmd, args, { stdio: 'ignore', detached: true });
    // spawn errors (e.g. xdg-open not installed on a headless box) surface
    // asynchronously on the child, NOT as a sync throw — swallow them so the
    // server keeps running. The URL is printed regardless.
    child.on('error', () => undefined);
    child.unref();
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

  if (opts.port !== undefined && !Number.isFinite(opts.port)) {
    console.error('Invalid --port value. Pass a number (e.g. --port 4318) or omit it for an automatic port.');
    process.exit(1);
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
