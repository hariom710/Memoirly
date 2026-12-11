import { expect, test, type Page } from '@playwright/test';

const password = 'capsule-server-password-123';

async function boot(page: Page) {
  const username = `capsule${Date.now()}`;
  await page.goto('/register');
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByLabel('Confirm password').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('Save your recovery key')).toBeVisible();
  await page.getByLabel('Type the key again to confirm you saved it').fill((await page.getByTestId('recovery-key').innerText()).trim());
  await page.getByRole('button', { name: /I saved it/ }).click();
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Unlock your memories' }).click();
  await page.getByRole('link', { name: 'Dashboard' }).click();
  await expect(page.getByTestId('dashboard-screen')).toBeVisible();
  await page.getByRole('link', { name: 'Diary' }).click();
  await expect(page.getByLabel('Diary entry')).toBeVisible();
  await page.getByRole('link', { name: 'Time Capsules' }).click();
  await expect(page.getByTestId('time-capsule-screen')).toBeVisible();
}

test('server capsules: encrypted create, sealed state, open, trash + restore', async ({ page }) => {
  test.setTimeout(120_000);
  const posts: string[] = [];
  page.on('request', (r) => { if (r.url().includes('/api/capsules') && r.method() !== 'GET') posts.push(r.postData() ?? ''); });
  await boot(page);
  await page.getByLabel('Title').fill('Server future');
  await page.getByLabel('Opening date').fill('2999-01-01');
  await page.getByRole('button', { name: 'Create capsule' }).click();
  const future = page.getByTestId('capsule-row').filter({ hasText: 'Server future' });
  await expect(future.getByTestId('capsule-state')).toHaveText('scheduled');
  await expect(future.getByTestId('capsule-letter')).toHaveCount(0);
  expect(posts.join('\n')).not.toContain('Server future');

  await page.getByLabel('Title').fill('Server ready');
  await page.getByLabel('Letter').fill('server letter secret');
  await page.getByLabel('Opening date').fill('2020-01-01');
  await page.getByRole('button', { name: 'Create capsule' }).click();
  const ready = page.getByTestId('capsule-row').filter({ hasText: 'Server ready' });
  await expect(ready.getByTestId('capsule-state')).toHaveText('ready');
  await ready.getByRole('button', { name: 'Open', exact: true }).click();
  await ready.getByRole('button', { name: 'Confirm opening' }).click();
  await expect(ready.getByTestId('capsule-state')).toHaveText('opened');
  await expect(ready.getByTestId('capsule-letter')).toHaveText('server letter secret');
  await ready.getByRole('button', { name: 'Move to trash' }).click();
  await ready.getByRole('button', { name: 'Confirm delete' }).click();
  await expect(page.getByTestId('capsule-row').filter({ hasText: 'Server ready' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Restore' }).click();
  await expect(page.getByTestId('capsule-row').filter({ hasText: 'Server ready' })).toHaveCount(1);
  await page.screenshot({ path: 'test-results/server-capsules-desktop.png', fullPage: true });
});

test('server capsules: navigation + restriction notice + mobile', async ({ page }) => {
  test.setTimeout(120_000);
  await boot(page);
  await expect(page.getByText(/application-level restriction, not a cryptographic time lock/i)).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId('time-capsule-screen')).toBeVisible();
  await page.screenshot({ path: 'test-results/server-capsules-mobile.png', fullPage: true });
});
