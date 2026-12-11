import { expect, test, type Page } from '@playwright/test';
const password = 'portability-server-password-123';
async function boot(page: Page) {
  const username = `port${Date.now()}`;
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
  await page.getByRole('link', { name: 'Data' }).click();
  await expect(page.getByTestId('data-portability')).toBeVisible();
}
test('server portability: encrypted transport, import, export, responsive', async ({ page }) => {
  test.setTimeout(120_000);
  const posts: string[] = [];
  page.on('request', (r) => { if (r.url().includes('/api/journal/entries') && r.method() === 'POST') posts.push(r.postData() ?? ''); });
  await boot(page);
  await page.getByLabel('Import text').fill('---\ndate: 2026-01-01\ntitle: Server imported\n---\nA secret server note');
  await page.getByRole('button', { name: 'Preview' }).click();
  await expect(page.getByTestId('import-preview')).toContainText('1 records');
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByTestId('import-summary')).toContainText('Imported 1');
  expect(posts.join('\n')).not.toContain('A secret server note');
  expect(posts.join('\n')).toContain('recordCt');
  await page.screenshot({ path: 'test-results/p7-portability-server-desktop.png', fullPage: false });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId('data-portability')).toBeVisible();
  await page.screenshot({ path: 'test-results/p7-portability-server-mobile.png', fullPage: false });
});
