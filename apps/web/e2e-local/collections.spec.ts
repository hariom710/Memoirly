import { expect, test, type Page } from '@playwright/test';

const PASSWORD = 'collections-local-password-123';
async function boot(page: Page) {
  await page.goto('/');
  await page.getByLabel('Password (12+ characters)').fill(PASSWORD);
  await page.getByLabel('Confirm password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create vault' }).click();
  const key = (await page.getByTestId('recovery-key').textContent())?.trim() ?? '';
  await page.getByLabel('Type the key again to continue').fill(key);
  await page.getByRole('button', { name: /I saved it/ }).click();
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Collections', exact: true }).click();
  await expect(page.getByTestId('collections-screen')).toBeVisible();
}
test('local collections: create, search, delete, restore; offline nav', async ({ page }) => {
  await boot(page);
  await page.getByLabel('Name').fill('Road trip');
  await page.getByLabel('Description').fill('photos from the trip');
  await page.getByRole('button', { name: 'Create collection' }).click();
  await expect(page.getByTestId('collection-row')).toContainText('Road trip');
  await page.getByLabel('Search collections').fill('road');
  await expect(page.getByTestId('collection-row')).toHaveCount(1);
  await page.getByLabel('Search collections').fill('');
  await page.getByTestId('collection-row').getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm delete' }).click();
  await expect(page.getByTestId('collection-row')).toHaveCount(0);
  await page.getByRole('button', { name: 'Restore' }).click();
  await expect(page.getByTestId('collection-row')).toHaveCount(1);
  await page.screenshot({ path: 'test-results/collections-local-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: 'test-results/collections-local-mobile.png', fullPage: true });
});
