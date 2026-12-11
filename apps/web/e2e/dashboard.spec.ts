import { expect, test, type Page } from '@playwright/test';
const password = 'dashboard-server-password-123';
async function boot(page: Page) {
  const username = `dash${Date.now()}`;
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
  await expect(page.getByTestId('dashboard-screen')).toBeVisible();
}
test('server dashboard: default landing, real stats, nav, responsive', async ({ page }) => {
  test.setTimeout(120_000);
  await boot(page);
  await expect(page.getByTestId('widget-entries')).toContainText('0');
  await expect(page.getByRole('link', { name: 'Trackers', exact: true })).toBeVisible();
  await page.getByLabel('Date range').selectOption('30d');
  await expect(page.getByLabel('Date range')).toHaveValue('30d');
  await page.screenshot({ path: 'test-results/dashboard-server-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId('dashboard-screen')).toBeVisible();
  await page.screenshot({ path: 'test-results/dashboard-server-mobile.png', fullPage: true });
});
