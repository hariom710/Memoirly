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
    command: 'pnpm --filter @memoirly/api start',
    url: 'http://localhost:3000/health',
    // Test-only: the E2E suite performs many auth calls from one IP.
    env: { NODE_ENV: 'production', DISABLE_RATE_LIMIT: '1' },
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
