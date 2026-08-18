import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const root = process.cwd();

const serverBundle = path.join(root, 'dist/apps/server/main.js');
const staticDir = path.join(root, 'dist/apps/claude-inspector');

const { start } = require(serverBundle);
const { url } = await start({ staticDir });
console.log(`\n  Claude Inspector (dev web) running at ${url}`);
console.log('  Press Ctrl+C to stop.\n');
