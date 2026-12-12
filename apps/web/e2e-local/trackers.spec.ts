import { expect, test } from '@playwright/test';

const PASSWORD = 'local-tracker-password-123';

async function boot(page: import('@playwright/test').Page) {
  await page.goto('/');
  await page.getByLabel('Password (12+ characters)').fill(PASSWORD);
  await page.getByLabel('Confirm password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create vault' }).click();
  const key = (await page.getByTestId('recovery-key').textContent())?.trim() ?? '';
  await page.getByLabel('Type the key again to continue').fill(key);
  await page.getByRole('button', { name: /I saved it/ }).click();
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Trackers', exact: true }).click();
}

test('local trackers: navigate, save real encrypted mood, persist after reload, edit, delete', async ({ page }) => {
  await boot(page);
  await expect(page.getByTestId('tracker-hub')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mood' })).toBeVisible();
  await page.getByLabel('Mood', { exact: true }).fill('calm');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByTestId('tracker-row')).toContainText('calm');
  await expect(page.getByTestId('tracker-stat')).toContainText('1 mood entries');
  await page.screenshot({ path: 'test-results/trackers-desktop.png', fullPage: true });

  // reload + unlock + tracker persists (real encrypted IndexedDB)
  await page.reload();
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Unlock', exact: true }).click();
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Trackers', exact: true }).click();
  await expect(page.getByTestId('tracker-row')).toContainText('calm');

  // edit
  await page.getByRole('button', { name: 'Edit' }).click();
  await page.getByLabel('Mood', { exact: true }).fill('happy');
  await page.getByRole('button', { name: 'Update' }).click();
  await expect(page.getByTestId('tracker-row')).toContainText('happy');

  // delete
  await page.getByTestId('tracker-row').getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByTestId('tracker-row')).toHaveCount(0);
});

test('local trackers: all 11 module buttons reachable + mobile viewport', async ({ page }) => {
  await boot(page);
  const labels = ['Mood', 'Habit', 'Food', 'Sleep', 'Goal', 'Gratitude', 'Dream', 'Expense', 'Daily Tasks', 'Life Timeline', 'Achievements'];
  for (const label of labels) {
    await page.getByRole('button', { name: label, exact: true }).click();
    await expect(page.getByRole('heading', { name: label, exact: true })).toBeVisible();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Mood', exact: true }).click();
  await expect(page.getByTestId('tracker-hub')).toBeVisible();
  await page.screenshot({ path: 'test-results/trackers-mobile.png', fullPage: true });
});
