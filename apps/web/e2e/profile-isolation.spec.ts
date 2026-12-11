import { expect, test, type Page } from '@playwright/test';

const PASSWORD = 'profile-server-password-123';

async function boot(page: Page) {
  const username = `profile${Date.now()}`;
  await page.goto('/register');
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Confirm password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('Save your recovery key')).toBeVisible();
  await page.getByLabel('Type the key again to confirm you saved it').fill((await page.getByTestId('recovery-key').innerText()).trim());
  await page.getByRole('button', { name: /I saved it/ }).click();
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Unlock your memories' }).click();
  if (await page.getByTestId('onboarding').isVisible()) {
    await page.getByRole('button', { name: 'Skip' }).click();
  }
  return username;
}

const nav = (page: Page) => page.getByRole('navigation', { name: 'Main navigation' });

test('server private profile stays hidden from exports, analytics and journal views', async ({ page }) => {
  test.setTimeout(120_000);
  await boot(page);

  await nav(page).getByRole('link', { name: 'Settings' }).click();
  await page.getByLabel('Preferred name').fill('Asha');
  await page.getByRole('button', { name: 'Save private profile' }).click();
  await expect(page.getByText('Private profile saved encrypted.')).toBeVisible();

  await nav(page).getByRole('link', { name: 'Dashboard' }).click();
  await expect(page.locator('h1.m-editorial')).toContainText('Asha');
  expect(await page.getByText('memoirly-private-profile').count()).toBe(0);

  await nav(page).getByRole('link', { name: 'Journal' }).click();
  expect(await page.getByText('memoirly-private-profile').count()).toBe(0);
  expect(await page.locator('body').innerText()).not.toContain('"preferredName"');

  await nav(page).getByRole('link', { name: 'Data' }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download JSON' }).click(),
  ]);
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  const text = Buffer.concat(chunks).toString('utf8');
  expect(text).not.toContain('memoirly-private-profile');
  expect(text).not.toContain('Asha');
  expect(text).not.toContain('preferredName');

  await page.getByRole('button', { name: 'Account menu' }).click();
  await expect(page.getByRole('button', { name: 'Account menu' })).toContainText('Asha');
});
