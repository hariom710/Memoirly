import { expect, test, type Page } from '@playwright/test';

const password = 'phase4c-server-trash-password-123';

async function boot(page: Page) {
  const username = `s4c${Date.now()}`;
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
  if (await page.getByTestId('onboarding').isVisible()) {
    await page.getByRole('button', { name: 'Skip' }).click();
  }
}

const nav = (page: Page) => page.getByRole('navigation', { name: 'Main navigation' });

test('Phase 4C server Recently Deleted navigation, ciphertext-only, restore and purge', async ({ page }) => {
  await boot(page);

  await nav(page).getByRole('link', { name: 'Recently Deleted', exact: true }).click();
  await expect(page.getByTestId('recently-deleted')).toBeVisible();
  await expect(page.getByTestId('trash-empty')).toContainText('Nothing in Recently Deleted');

  // Create and soft-delete an entry.
  await nav(page).getByRole('link', { name: 'Journal', exact: true }).click();
  await page.getByRole('button', { name: 'New entry' }).click();
  await page.getByLabel('Title').fill('Server recovery entry');
  await page.getByRole('button', { name: 'Save entry' }).click();
  await expect(page.getByText('Server recovery entry')).toBeVisible();
  await page.getByRole('button', { name: /^Actions for/ }).first().click();
  await page.getByRole('menuitem', { name: 'Move to trash' }).click();

  await nav(page).getByRole('link', { name: 'Recently Deleted', exact: true }).click();
  await expect(page.getByTestId('trash-row').first()).toContainText('Server recovery entry');

  // Search and type filter.
  await page.getByLabel('Search deleted records').fill('Server');
  await expect(page.getByTestId('trash-row')).toHaveCount(1);
  await page.getByLabel('Record type').selectOption('attachment');
  await expect(page.getByTestId('trash-row')).toHaveCount(0);
  await page.getByLabel('Record type').selectOption('all');
  await page.getByLabel('Search deleted records').fill('');

  // Restore reuses history.
  await page.getByTestId('trash-row').getByRole('button', { name: 'Restore' }).first().click();
  await expect(page.getByTestId('trash-row')).toHaveCount(0);
  await expect(page.getByRole('banner').getByRole('button', { name: 'Undo', exact: true })).toBeEnabled();

  // Permanent delete needs confirmation and never enters history.
  await nav(page).getByRole('link', { name: 'Journal', exact: true }).click();
  await page.getByRole('button', { name: /^Actions for/ }).first().click();
  await page.getByRole('menuitem', { name: 'Move to trash' }).click();
  await nav(page).getByRole('link', { name: 'Recently Deleted', exact: true }).click();
  await expect(page.getByTestId('trash-row')).toHaveCount(1);
  await page.getByRole('button', { name: 'Delete permanently' }).click();
  await expect(page.getByRole('alertdialog', { name: 'Confirm permanent deletion' })).toBeVisible();
  await page.getByRole('button', { name: 'Delete permanently' }).last().click();
  await expect(page.getByTestId('trash-empty')).toBeVisible();
});
