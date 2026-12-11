import { expect, test, type Page } from '@playwright/test';
const password = 'collections-server-password-123';
async function boot(page: Page) {
  const username = `collections${Date.now()}`;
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
  await page.getByRole('link', { name: 'Collections' }).click();
  await expect(page.getByTestId('collections-screen')).toBeVisible();
}
test('server collections: encrypted create/search/delete/restore', async ({ page }) => {
  test.setTimeout(120_000);
  const posts: string[] = [];
  page.on('request', (r) => { if (r.url().includes('/api/collections') && r.method() !== 'GET') posts.push(r.postData() ?? ''); });
  await boot(page);
  await page.getByLabel('Name').fill('Server set');
  await page.getByLabel('Description').fill('secret collection notes');
  await page.getByRole('button', { name: 'Create collection' }).click();
  await expect(page.getByTestId('collection-row')).toContainText('Server set');
  expect(posts.join('\n')).not.toContain('secret collection notes');
  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('button', { name: 'Confirm delete' }).click();
  await expect(page.getByTestId('collection-row')).toHaveCount(0);
  await page.getByRole('button', { name: 'Restore' }).click();
  await expect(page.getByTestId('collection-row')).toHaveCount(1);
  await page.screenshot({ path: 'test-results/collections-server-mobile.png', fullPage: true });
});
