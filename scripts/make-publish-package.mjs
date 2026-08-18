import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const out = path.join(root, 'dist', 'publish');
const rootPkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

const serverBundle = path.join(root, 'dist/apps/server/main.js');
const frontendDir = path.join(root, 'dist/apps/claude-inspector');

// Guard: fail with an actionable message if run directly before the builds exist
// (the `nx package server` target dependsOn build, so this only bites direct invocation).
if (!fs.existsSync(serverBundle) || !fs.existsSync(frontendDir)) {
  console.error(
    'Build outputs missing. Run `npx nx package server` (recommended), or build first:\n' +
      '  npx nx build server && npx nx build @org/claude-inspector'
  );
  process.exit(1);
}

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'server'), { recursive: true });
fs.mkdirSync(path.join(out, 'bin'), { recursive: true });

// Server bundle (+ its sourcemap when present, so the bundle's trailing
// //# sourceMappingURL comment resolves and crash stack traces stay debuggable).
fs.copyFileSync(serverBundle, path.join(out, 'server/main.js'));
if (fs.existsSync(`${serverBundle}.map`)) {
  fs.copyFileSync(`${serverBundle}.map`, path.join(out, 'server/main.js.map'));
}

// Built React static assets
fs.cpSync(frontendDir, path.join(out, 'server/claude-inspector'), { recursive: true });

// Launcher
fs.copyFileSync(path.join(root, 'bin/claude-inspector.js'), path.join(out, 'bin/claude-inspector.js'));

// Minimal publishable package.json (zero runtime deps).
// NOTE: version is a placeholder derived from the (pinned 0.0.0) monorepo root.
// Before wiring an actual `npm publish`, source the version from something real
// (a git tag / manual bump) — otherwise repeated publishes collide on 0.1.0.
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
