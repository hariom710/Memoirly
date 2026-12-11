import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const root = fileURLToPath(new URL('../..', import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@memoirly/shared': path.resolve(root, 'packages/shared/src/index.ts'),
      '@memoirly/crypto/fixtures': path.resolve(root, 'packages/crypto/src/fixtures.ts'),
      '@memoirly/crypto/encoding': path.resolve(root, 'packages/crypto/src/encoding.ts'),
      '@memoirly/crypto/web-provider': path.resolve(root, 'apps/web/src/lib/crypto/web-provider.ts'),
      '@memoirly/crypto': path.resolve(root, 'packages/crypto/src/index.ts'),
      '@memoirly/vault/store': path.resolve(root, 'packages/vault/src/store.ts'),
      '@memoirly/vault': path.resolve(root, 'packages/vault/src/index.ts'),
    },
  },
  test: {
    environment: 'jsdom',
    // argon2id-backed vault creation is memory-hard; under parallel load the
    // default 5s timeout flakes even though the tests pass in isolation.
    testTimeout: 30_000,
    // Observed cross-package resource contention (argon2id + jsdom workers)
    // caused intermittent state-cleanup flakes only when all suites ran in
    // parallel; bound workers rather than disabling or skipping tests.
    maxWorkers: 4,
    setupFiles: ['./test/setup.ts'],
    include: ['test/**/*.test.{ts,tsx}'],
  },
});
