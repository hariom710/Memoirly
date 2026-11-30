import { fileURLToPath } from 'node:url';

export default {
  resolve: {
    alias: {
      '@memoirly/crypto/encoding': fileURLToPath(new URL('../crypto/src/encoding.ts', import.meta.url)),
      '@memoirly/crypto/node-provider': fileURLToPath(new URL('../crypto/src/node-provider.ts', import.meta.url)),
      '@memoirly/crypto': fileURLToPath(new URL('../crypto/src/index.ts', import.meta.url)),
      '@memoirly/shared': fileURLToPath(new URL('../shared/src/index.ts', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    setupFiles: ['./test/setup.ts'],
    testTimeout: 20_000,
  },
};
