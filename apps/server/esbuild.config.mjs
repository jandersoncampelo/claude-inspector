import { build } from 'esbuild';

await build({
  bundle: true,
  platform: 'node',
  target: 'node20',
  sourcemap: true,
  entryPoints: ['apps/server/src/main.ts'],
  outfile: 'dist/apps/server/main.js',
});

console.log('Server build complete');
