import { expect, test } from '@playwright/test';

test('register, write, logout, login and decrypt', async ({ page }) => {
  const username = `e2e${Date.now()}`;
  const password = 'a-very-long-test-password-123';

  await page.goto('/register');
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByLabel('Confirm password').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByRole('button', { name: /I saved it/ }).click();

  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Unlock your memories' }).click();
  await expect(page.getByText('Autosaves 0.8s after you stop typing.')).toBeVisible();

  await page.getByLabel('Diary entry').fill('A private thought');
  await expect(page.getByText('Green = written · red = empty')).toBeVisible();
  await page.getByRole('button', { name: 'Log out' }).click();

  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Unlock your memories' }).click();
  await expect(page.getByLabel('Diary entry')).toHaveValue('A private thought');
});
