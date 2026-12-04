import { expect, test, type Page } from '@playwright/test';

const PASSWORD = 'capsule-local-password-123';

async function boot(page: Page) {
  await page.goto('/');
  await page.getByLabel('Password (12+ characters)').fill(PASSWORD);
  await page.getByLabel('Confirm password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create vault' }).click();
  const key = (await page.getByTestId('recovery-key').textContent())?.trim() ?? '';
  await page.getByLabel('Type the key again to continue').fill(key);
  await page.getByRole('button', { name: /I saved it/ }).click();
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Time Capsules', exact: true }).click();
  await expect(page.getByTestId('time-capsule-screen')).toBeVisible();
}

test('local time capsule: sealed future, ready opening, trash + restore, no plaintext in sealed UI', async ({ page }) => {
  await boot(page);
  await page.getByLabel('Title').fill('Future letter');
  await page.getByLabel('Opening date').fill('2999-01-01');
  await page.getByRole('button', { name: 'Create capsule' }).click();
  const future = page.getByTestId('capsule-row').filter({ hasText: 'Future letter' });
  await expect(future.getByTestId('capsule-state')).toHaveText('scheduled');
  await expect(future.getByTestId('capsule-countdown')).toBeVisible();
  await expect(future.getByTestId('capsule-letter')).toHaveCount(0);

  await page.getByLabel('Title').fill('Ready letter');
  await page.getByLabel('Letter').fill('the secret letter body');
  await page.getByLabel('Opening date').fill('2020-01-01');
  await page.getByRole('button', { name: 'Create capsule' }).click();
  const ready = page.getByTestId('capsule-row').filter({ hasText: 'Ready letter' });
  await expect(ready.getByTestId('capsule-state')).toHaveText('ready');
  await ready.getByRole('button', { name: 'Open', exact: true }).click();
  await ready.getByRole('button', { name: 'Confirm opening' }).click();
  await expect(ready.getByTestId('capsule-state')).toHaveText('opened');
  await expect(ready.getByTestId('capsule-letter')).toHaveText('the secret letter body');

  await ready.getByRole('button', { name: 'Move to trash' }).click();
  await ready.getByRole('button', { name: 'Confirm delete' }).click();
  await expect(page.getByTestId('capsule-row').filter({ hasText: 'Ready letter' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Restore' }).click();
  await expect(page.getByTestId('capsule-row').filter({ hasText: 'Ready letter' })).toHaveCount(1);

  await page.screenshot({ path: 'test-results/timecapsule-desktop.png', fullPage: true });
});

test('local time capsule: all controls reachable + mobile viewport', async ({ page }) => {
  await boot(page);
  await expect(page.getByLabel('Search capsules')).toBeVisible();
  await expect(page.getByRole('button', { name: /Sort:/ })).toBeVisible();
  await expect(page.getByText(/application-level restriction, not a cryptographic time lock/i)).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId('time-capsule-screen')).toBeVisible();
  await page.screenshot({ path: 'test-results/timecapsule-mobile.png', fullPage: true });
});
