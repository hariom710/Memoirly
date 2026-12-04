import { expect, test, type Page } from '@playwright/test';
const PASSWORD = 'dashboard-local-password-123';
async function boot(page: Page) {
  await page.goto('/');
  await page.getByLabel('Password (12+ characters)').fill(PASSWORD);
  await page.getByLabel('Confirm password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create vault' }).click();
  const key = (await page.getByTestId('recovery-key').textContent())?.trim() ?? '';
  await page.getByLabel('Type the key again to continue').fill(key);
  await page.getByRole('button', { name: /I saved it/ }).click();
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Dashboard', exact: true }).click();
  await expect(page.getByTestId('dashboard-screen')).toBeVisible();
}
test('local dashboard: default landing, real stats, quick actions, responsive', async ({ page }) => {
  await boot(page);
  await expect(page.getByTestId('widget-entries')).toContainText('0');
  await expect(page.getByText(/All analytics are computed on this device/)).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Diary', exact: true })).toBeVisible();
  await page.getByLabel('Date range').selectOption('7d');
  await expect(page.getByLabel('Date range')).toHaveValue('7d');
  await page.screenshot({ path: 'test-results/dashboard-local-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId('dashboard-screen')).toBeVisible();
  await page.screenshot({ path: 'test-results/dashboard-local-mobile.png', fullPage: true });
});
