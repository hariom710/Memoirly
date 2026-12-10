import { expect, test, type Page } from '@playwright/test';

const PASSWORD = 'visual-review-password-123';

async function unlockOrCreate(page: Page) {
  await page.goto('/');
  await page.screenshot({ path: 'test-results/appearance-unlock-harmony.png' });
  await page.getByLabel('Password (12+ characters)').fill(PASSWORD);
  await page.getByLabel('Confirm password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create vault' }).click();
  const key = (await page.getByTestId('recovery-key').textContent())?.trim() ?? '';
  await page.getByLabel('Type the key again to continue').fill(key);
  await page.getByRole('button', { name: /I saved it/ }).click();
  await expect(page.getByTestId('dashboard-screen')).toBeVisible();
}

test('signature palette screenshots: unlock, dashboard, journal, trackers, appearance', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await unlockOrCreate(page);

  await expect(page.locator('html')).toHaveAttribute('data-palette', 'harmony');
  await page.waitForTimeout(600); // let entrance motion settle before capture
  await page.screenshot({ path: 'test-results/appearance-dashboard-harmony.png' });

  const mainNav = page.getByRole('navigation', { name: 'Main navigation' });

  await mainNav.getByRole('button', { name: 'Journal', exact: true }).click();
  await page.getByRole('button', { name: 'New entry' }).click();
  await page.getByLabel('Title').fill('A quiet evening');
  await page.locator('.prose-editor').fill('The light was soft, and the room smelled of rain. I wrote a little, then sat still.');
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'test-results/appearance-journal-paper.png' });

  await mainNav.getByRole('button', { name: 'Trackers', exact: true }).click();
  await page.getByLabel('Mood', { exact: true }).fill('Happiness');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByTestId('tracker-row').first()).toBeVisible();
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'test-results/appearance-tracker-module.png' });

  await mainNav.getByRole('button', { name: 'Settings', exact: true }).click();
  const panel = page.getByTestId('appearance-settings');
  await expect(panel).toBeVisible();
  await expect(page.getByTestId('theme-preset-harmony')).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'test-results/appearance-settings-harmony.png' });

  await page.getByTestId('theme-preset-midnight').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('html')).toHaveAttribute('data-palette', 'midnight');
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'test-results/appearance-settings-midnight.png' });

  await page.getByRole('button', { name: 'Save appearance' }).click();
  await page.reload();
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Unlock', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-palette', 'midnight');
  await page.getByTestId('dashboard-screen').waitFor();
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'test-results/appearance-dashboard-midnight.png' });
});
