import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e-local',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: 'http://localhost:4174',
    ...devices['Desktop Chrome'],
  },
  webServer: {
    command: 'pnpm --filter @memoirly/web preview:local',
    url: 'http://localhost:4174/',
    env: { NODE_ENV: 'test' },
    stdout: 'pipe',
    stderr: 'pipe',
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
