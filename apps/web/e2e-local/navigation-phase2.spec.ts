import { expect, test, type Page } from '@playwright/test';

const PASSWORD = 'phase2-nav-password-123';

async function boot(page: Page) {
  await page.goto('/');
  await page.getByLabel('Password (12+ characters)').fill(PASSWORD);
  await page.getByLabel('Confirm password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create vault' }).click();
  const key = (await page.getByTestId('recovery-key').innerText()).trim();
  await page.getByLabel('Type the key again to continue').fill(key);
  await page.getByRole('button', { name: 'I saved it — continue' }).click();
  await expect(page.getByText('Dashboard preferences')).toBeVisible();
}

const nav = (page: Page) => page.getByRole('navigation', { name: 'Main navigation' });

test('shared shell, responsive sidebar, history, quick-create and lock isolation', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await boot(page);
  await expect(page.getByRole('banner')).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toContainText('Dashboard');
  await expect(nav(page).getByRole('button', { name: 'Journal', exact: true })).not.toHaveClass(/m-module-chip/);
  await page.waitForTimeout(600); // let entrance motion settle before capture
  await page.screenshot({ path: 'test-results/p2-local-shell-wide.png' });

  await nav(page).getByRole('button', { name: 'Journal', exact: true }).click();
  await nav(page).getByRole('button', { name: 'Trackers', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toContainText('Trackers');
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toContainText('Journal');
  await page.getByRole('button', { name: 'Forward' }).click();
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toContainText('Trackers');

  await page.getByRole('button', { name: 'Quick create' }).click();
  await page.getByRole('menuitem', { name: 'New mood entry' }).click();
  await expect(page.getByText('Mood saved.', { exact: false }).or(page.getByRole('heading', { name: 'Mood' })).first()).toBeVisible();

  await page.getByRole('button', { name: 'Compact sidebar' }).click();
  await expect(page.getByRole('button', { name: 'Expand sidebar' })).toBeVisible();
  await page.reload();
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Unlock', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Expand sidebar' })).toBeVisible();
  await page.getByRole('button', { name: 'Expand sidebar' }).click();

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(nav(page).getByRole('button', { name: 'Settings', exact: true })).toBeVisible();
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'test-results/p2-local-shell-mobile.png' });
  await page.getByRole('button', { name: 'Compact sidebar' }).click();
  await expect(page.getByRole('button', { name: 'Expand sidebar' })).toBeVisible();
  await expect(nav(page).getByRole('button', { name: 'Settings', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Expand sidebar' }).click();

  await nav(page).getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('menuitem', { name: 'Lock vault' }).click();
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Unlock', exact: true }).click();
  await expect(page.getByRole('banner').getByRole('button', { name: 'Back' })).toBeDisabled();
  await expect(page.getByRole('banner').getByRole('button', { name: 'Forward' })).toBeDisabled();
});
