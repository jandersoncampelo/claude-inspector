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
