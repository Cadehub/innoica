import path from 'node:path';
import { defineConfig } from 'vitest/config';

const repoRoot = path.resolve(__dirname, '../..');

export default defineConfig({
  root: repoRoot,
  resolve: {
    // Array form enforces order: '@innoica/shared/server' BEFORE '@innoica/shared'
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
    include: ['tests/automation-e2e/**/*.e2e.ts'],
    exclude: ['**/node_modules/**', '**/dist/**', '**/.next/**'],
    testTimeout: 30_000,
    hookTimeout: 15_000,
    clearMocks: true,
    restoreMocks: true,
  },
});
