import path from 'node:path';
import { defineConfig } from 'vitest/config';

const repoRoot = path.resolve(__dirname);

export default defineConfig({
  root: repoRoot,
  resolve: {
    alias: [
      {
        find: '@innoica/shared/server',
        replacement: path.resolve(repoRoot, 'packages/shared/src/server.ts'),
      },
      {
        find: '@innoica/shared',
        replacement: path.resolve(repoRoot, 'packages/shared/src/index.ts'),
      },
      {
        find: '@innoica/database',
        replacement: path.resolve(repoRoot, 'packages/database/src/index.ts'),
      },
      {
        find: '@',
        replacement: path.resolve(repoRoot, 'apps/web/src'),
      },
      {
        find: 'next/server',
        replacement: path.resolve(repoRoot, 'apps/web/node_modules/next/server.js'),
      },
    ],
  },
  test: {
    environment: 'node',
    include: [
      'packages/**/*.{test,spec}.ts',
      'services/**/*.{test,spec}.ts',
      'apps/**/*.{test,spec}.ts',
      'tests/**/*.{test,spec}.ts',
    ],
    exclude: ['**/node_modules/**', '**/dist/**', '**/.next/**', 'unslop/**'],
    testTimeout: 30_000,
    hookTimeout: 15_000,
    clearMocks: true,
    restoreMocks: true,
  },
});
