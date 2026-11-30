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
      '@memoirly/crypto': path.resolve(root, 'packages/crypto/src/index.ts'),
      '@memoirly/crypto/encoding': path.resolve(root, 'packages/crypto/src/encoding.ts'),
      '@memoirly/crypto/web-provider': path.resolve(root, 'apps/web/src/lib/crypto/web-provider.ts'),
      '@memoirly/vault': path.resolve(root, 'packages/vault/src/index.ts'),
      '@memoirly/vault/store': path.resolve(root, 'packages/vault/src/store.ts'),
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./test/setup.ts'],
    include: ['test/**/*.test.{ts,tsx}'],
  },
});
