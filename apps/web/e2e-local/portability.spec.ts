import { expect, test, type Page } from '@playwright/test';
const PASSWORD = 'portability-local-password-123';
async function boot(page: Page) {
  await page.goto('/');
  await page.getByLabel('Password (12+ characters)').fill(PASSWORD);
  await page.getByLabel('Confirm password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create vault' }).click();
  const key = (await page.getByTestId('recovery-key').textContent())?.trim() ?? '';
  await page.getByLabel('Type the key again to continue').fill(key);
  await page.getByRole('button', { name: /I saved it/ }).click();
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Data', exact: true }).click();
  await expect(page.getByTestId('data-portability')).toBeVisible();
}
test('local portability: privacy notice, preview, import, export, responsive', async ({ page }) => {
  await boot(page);
  await expect(page.getByText(/NOT encrypted/)).toBeVisible();
  await page.getByLabel('Import text').fill('---\ndate: 2026-01-01\ntitle: Imported\n---\nA local imported note');
  await page.getByRole('button', { name: 'Preview' }).click();
  await expect(page.getByTestId('import-preview')).toContainText('1 records');
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByTestId('import-summary')).toContainText('Imported 1');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /Download JSON/ }).click();
  expect((await download).suggestedFilename()).toBe('memoirly-export.json');
  await page.screenshot({ path: 'test-results/p7-portability-local-desktop.png', fullPage: false });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId('data-portability')).toBeVisible();
  await page.screenshot({ path: 'test-results/p7-portability-local-mobile.png', fullPage: false });
});
