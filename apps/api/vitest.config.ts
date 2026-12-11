import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    setupFiles: ['./test/setup.ts'],
    // Crypto flows (register + login + rewrap) exceed 5 s on slower CI runners.
    testTimeout: 20_000,
    // One worker keeps the shared disposable Postgres DB deterministic when
    // the workspace test command runs packages in parallel.
    maxWorkers: 1,
  },
});
