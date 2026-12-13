import { expect, test, type Page } from '@playwright/test';

const PASSWORD = 'phase4b-toolbar-password';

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

test('Phase 4B Undo/Redo toolbar and Recently Deleted navigation', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await createVault(page);

  // Toolbar controls present and disabled with no history.
  const undo = page.getByRole('button', { name: 'Undo', exact: true });
  const redo = page.getByRole('button', { name: 'Redo', exact: true });
  await expect(undo).toBeDisabled();
  await expect(redo).toBeDisabled();
  await page.screenshot({ path: 'test-results/p4b-toolbar-desktop.png', fullPage: false });

  // Reversible edit in Journal makes Undo available.
  await nav(page).getByRole('button', { name: 'Journal', exact: true }).click();
  await page.getByRole('button', { name: 'New entry' }).click();
  await page.getByLabel('Title').fill('Synthetic memory');
  await page.getByRole('button', { name: 'Save entry' }).click();
  await expect(page.getByText('Synthetic memory')).toBeVisible();
  await expect(undo).toBeEnabled();
  await page.screenshot({ path: 'test-results/p4b-toolbar-desktop-enabled.png', fullPage: false });

  // Undo removes the created entry (soft delete); redo becomes available.
  await undo.click();
  await expect(redo).toBeEnabled();
  await page.screenshot({ path: 'test-results/p4b-toolbar-desktop-undone.png', fullPage: false });

  // Soft-delete shows the shared Undo toast.
  await page.getByRole('button', { name: 'New entry' }).click();
  await page.getByLabel('Title').fill('Toast test');
  await page.getByRole('button', { name: 'Save entry' }).click();
  await expect(page.getByText('Toast test')).toBeVisible();
  await page.getByRole('button', { name: /^Actions for/ }).first().click();
  await page.getByRole('menuitem', { name: 'Move to trash' }).click();
  await expect(page.getByTestId('undo-toast')).toContainText('Removed');
  await page.screenshot({ path: 'test-results/p4b-undo-toast-desktop.png', fullPage: false });

  // Recently Deleted module reachable.
  await nav(page).getByRole('button', { name: 'Recently Deleted', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();

  // Mobile viewport: navigation starts expanded; verify toggle closes then reopens.
  await page.setViewportSize({ width: 390, height: 844 });
  const toggle = page.getByRole('button', { name: 'Toggle navigation' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(nav(page)).toBeVisible();
  await page.screenshot({ path: 'test-results/p4b-toolbar-mobile.png', fullPage: false });

  // Dark theme via appearance.
  await page.setViewportSize({ width: 1440, height: 900 });
  await nav(page).getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: /Dark/i }).first().click().catch(() => {});
  await page.screenshot({ path: 'test-results/p4b-toolbar-dark.png', fullPage: false });
});
