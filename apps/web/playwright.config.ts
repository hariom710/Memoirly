import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3000',
    ...devices['Desktop Chrome'],
  },
  webServer: {
    // Explicit E2E-only mode; refused by the API when NODE_ENV=production.
    command: 'pnpm --filter @memoirly/api start',
    url: 'http://localhost:3000/health',
    env: {
      NODE_ENV: 'test',
      MEMOIRLY_E2E_TEST_MODE: '1',
      DISABLE_RATE_LIMIT: '1',
    },
    stdout: 'pipe',
    stderr: 'pipe',
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
