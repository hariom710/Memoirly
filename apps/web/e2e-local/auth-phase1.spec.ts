import { expect, test, type Page } from '@playwright/test';

const OLD_PASSWORD = 'phase1-old-password-123';
const NEW_PASSWORD = 'phase1-new-password-456';

async function createVault(page: Page) {
  await page.getByLabel('Password (12+ characters)').fill(OLD_PASSWORD);
  await page.getByLabel('Confirm password').fill(OLD_PASSWORD);
  await page.getByRole('button', { name: 'Create vault' }).click();
  const key = (await page.getByTestId('recovery-key').innerText()).trim();
  await page.getByLabel('Type the key again to continue').fill(key);
  await page.getByRole('button', { name: 'I saved it — continue' }).click();
  await expect(page.getByText('Dashboard preferences')).toBeVisible();
  return key;
}

const nav = (page: Page) => page.getByRole('navigation', { name: 'Main navigation' });

test('local alias, recovery-key confirmation and password reset after recovery', async ({ page }) => {
  await page.goto('/');
  await page.screenshot({ path: 'test-results/p1-local-create.png' });
  const key = await createVault(page);

  await nav(page).getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByLabel('Alias for this vault').fill('My journal');
  await page.getByRole('button', { name: 'Save alias' }).click();
  await expect(page.getByText('Local alias saved.')).toBeVisible();

  // Regenerating requires the user to retype the displayed key.
  await page.getByRole('button', { name: 'Regenerate recovery key' }).click();
  const rotated = (await page.getByTestId('recovery-key').innerText()).trim();
  await page.screenshot({ path: 'test-results/p1-local-recovery-proof.png' });
  expect(rotated).not.toBe(key);
  await expect(page.getByRole('button', { name: 'I saved it — continue' })).toBeDisabled();
  await page.getByLabel('Type the key again to continue').fill(rotated);
  await page.getByRole('button', { name: 'I saved it — continue' }).click();
  await expect(page.getByText('Dashboard preferences')).toBeVisible();

  await page.getByRole('button', { name: 'Lock vault' }).click();
  await expect(page.locator('#vault-select option').first()).toHaveText('My journal');
  await expect(page.getByText(/aliases are visible before unlock/)).toBeVisible();
  await page.screenshot({ path: 'test-results/p1-local-unlock-alias.png' });

  await page.getByRole('button', { name: /Forgot password/ }).click();
  await page.screenshot({ path: 'test-results/p1-local-reset.png' });
  await page.getByLabel('Recovery key').fill(rotated);
  await page.getByLabel('New password', { exact: true }).fill(NEW_PASSWORD);
  await page.getByLabel('Confirm new password').fill(NEW_PASSWORD);
  await page.getByRole('button', { name: 'Set new password' }).click();
  await expect(page.getByText('Password updated. Unlock with your new password.')).toBeVisible();

  await page.getByLabel('Password', { exact: true }).fill(NEW_PASSWORD);
  await page.getByRole('button', { name: 'Unlock', exact: true }).click();
  await expect(page.getByText('Dashboard preferences')).toBeVisible();

  // The previous password is no longer accepted and records remain readable.
  await page.getByRole('button', { name: 'Lock vault' }).click();
  await page.getByLabel('Password', { exact: true }).fill(OLD_PASSWORD);
  await page.getByRole('button', { name: 'Unlock', exact: true }).click();
  await expect(page.getByText('Incorrect password.')).toBeVisible();
  await page.getByLabel('Password', { exact: true }).fill(NEW_PASSWORD);
  await page.getByRole('button', { name: 'Unlock', exact: true }).click();
  await expect(page.getByText('Dashboard preferences')).toBeVisible();
});
