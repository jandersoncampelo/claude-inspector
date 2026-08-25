import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const out = path.join(root, 'dist', 'publish');
const rootPkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

// npm scope. MUST match your npm username (or an npm org you belong to) —
// npm rejects a publish to a scope you don't own. Change this single constant
// if your npm account uses a different handle than your GitHub one.
const SCOPE = '@jandersoncampelo';
const PACKAGE_NAME = `${SCOPE}/claude-inspector`;
const REPO_URL = 'https://github.com/jandersoncampelo/claude-inspector';

// Version source of truth: the git tag, passed in by the release workflow as
// PACKAGE_VERSION. Falls back to the root package.json for local `npm run package`.
const version = process.env.PACKAGE_VERSION || rootPkg.version;
if (!/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(version)) {
  console.error(`Invalid version "${version}". Expected semver like 0.2.0 or 0.2.0-rc.1.`);
  process.exit(1);
}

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

// README so the npm package page isn't blank
if (fs.existsSync(path.join(root, 'README.md'))) {
  fs.copyFileSync(path.join(root, 'README.md'), path.join(out, 'README.md'));
}

// Minimal publishable package.json (zero runtime deps).
// `publishConfig.access: public` is REQUIRED for scoped packages — without it
// npm treats @scope/name as private and rejects the publish on a free account.
const pkg = {
  name: PACKAGE_NAME,
  version,
  description: 'Inspect your ~/.claude directory in the browser',
  license: rootPkg.license ?? 'MIT',
  bin: { 'claude-inspector': 'bin/claude-inspector.js' },
  files: ['bin/', 'server/'],
  keywords: ['claude', 'claude-code', 'inspector', 'anthropic', 'cli'],
  homepage: `${REPO_URL}#readme`,
  repository: { type: 'git', url: `git+${REPO_URL}.git` },
  bugs: { url: `${REPO_URL}/issues` },
  engines: { node: '>=20' },
  type: 'commonjs',
  publishConfig: { access: 'public' },
};
fs.writeFileSync(path.join(out, 'package.json'), JSON.stringify(pkg, null, 2));

// Ensure the launcher is executable on POSIX
try { fs.chmodSync(path.join(out, 'bin/claude-inspector.js'), 0o755); } catch { /* windows */ }

console.log(`Publish package assembled at dist/publish (${PACKAGE_NAME}@${version})`);
