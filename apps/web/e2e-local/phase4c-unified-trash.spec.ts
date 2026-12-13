import { expect, test, type Page } from '@playwright/test';

const PASSWORD = 'phase4c-unified-trash-password';

async function createVault(page: Page) {
  await page.getByLabel('Password (12+ characters)').fill(PASSWORD);
  await page.getByLabel('Confirm password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create vault' }).click();
  const key = (await page.getByTestId('recovery-key').innerText()).trim();
  await page.getByLabel('Type the key again to continue').fill(key);
  await page.getByRole('button', { name: 'I saved it — continue' }).click();
  await expect(page.getByTestId('onboarding')).toBeVisible();
  await page.getByRole('button', { name: 'Skip' }).click();
  await expect(page.getByTestId('onboarding')).toHaveCount(0);
}

const nav = (page: Page) => page.getByRole('navigation', { name: 'Main navigation' });

test('Phase 4C unified Recently Deleted: empty state, search, filters, confirmation, themes', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await createVault(page);

  // Empty trash.
  await nav(page).getByRole('button', { name: 'Recently Deleted', exact: true }).click();
  await expect(page.getByTestId('recently-deleted')).toBeVisible();
  await expect(page.getByTestId('trash-empty')).toContainText('Nothing in Recently Deleted');
  await page.screenshot({ path: 'test-results/p4c-trash-empty-desktop.png', fullPage: false });

  // Add a synthetic journal entry, then soft-delete it.
  await nav(page).getByRole('button', { name: 'Journal', exact: true }).click();
  await page.getByRole('button', { name: 'New entry' }).click();
  await page.getByLabel('Title').fill('Recovery test entry');
  await page.getByRole('button', { name: 'Save entry' }).click();
  await expect(page.getByText('Recovery test entry')).toBeVisible();
  await page.getByRole('button', { name: /^Actions for/ }).first().click();
  await page.getByRole('menuitem', { name: 'Move to trash' }).click();

  await nav(page).getByRole('button', { name: 'Recently Deleted', exact: true }).click();
  await expect(page.getByTestId('trash-row').first()).toContainText('Recovery test entry');
  await page.screenshot({ path: 'test-results/p4c-trash-desktop.png', fullPage: false });

  // Search and type filter.
  await page.getByLabel('Search deleted records').fill('Recovery');
  await expect(page.getByTestId('trash-row')).toHaveCount(1);
  await page.getByLabel('Record type').selectOption('attachment');
  await expect(page.getByTestId('trash-row')).toHaveCount(0);
  await page.getByLabel('Record type').selectOption('all');
  await page.getByLabel('Search deleted records').fill('');

  // Deletion confirmation dialog.
  await page.getByRole('button', { name: 'Delete permanently' }).click();
  await expect(page.getByRole('alertdialog', { name: 'Confirm permanent deletion' })).toBeVisible();
  await page.screenshot({ path: 'test-results/p4c-delete-confirmation-desktop.png', fullPage: false });
  await page.getByRole('button', { name: 'Cancel' }).click();

  // Mobile layout.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(nav(page)).toBeVisible();
  await page.screenshot({ path: 'test-results/p4c-trash-mobile.png', fullPage: false });

  // Dark theme.
  await page.setViewportSize({ width: 1440, height: 900 });
  await nav(page).getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: /Dark/i }).first().click();
  await nav(page).getByRole('button', { name: 'Recently Deleted', exact: true }).click();
  await expect(page.getByTestId('recently-deleted')).toBeVisible();
  await page.screenshot({ path: 'test-results/p4c-trash-dark.png', fullPage: false });
});
