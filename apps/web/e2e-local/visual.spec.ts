import { expect, test, type Page } from '@playwright/test';

const PASSWORD = 'visual-review-password-123';
async function boot(page: Page) {
  await page.goto('/');
  await page.getByLabel('Password (12+ characters)').fill(PASSWORD);
  await page.getByLabel('Confirm password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create vault' }).click();
  const key = (await page.getByTestId('recovery-key').textContent())?.trim() ?? '';
  await page.getByLabel('Type the key again to continue').fill(key);
  await page.getByRole('button', { name: /I saved it/ }).click();
  await expect(page.getByTestId('dashboard-screen')).toBeVisible();
}

test('phase 6 visual review across representative widths', async ({ page }) => {
  await boot(page);
  for (const width of [375, 390, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(500); // let entrance motion settle before capture
    await page.screenshot({ path: `test-results/p6-dashboard-${width}.png`, fullPage: false });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    expect(overflow, `horizontal overflow at ${width}px`).toBe(false);
  }
});

test('phase 6 appearance customization live + persistence', async ({ page }) => {
  await boot(page);
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Settings', exact: true }).click();
  const panel = page.getByTestId('appearance-settings');
  await expect(panel).toBeVisible();
  await panel.getByRole('button', { name: 'Sepia' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'sepia');
  await panel.getByRole('button', { name: 'Accent Rose' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-accent', 'rose');
  await page.screenshot({ path: 'test-results/p6-sepia-settings.png', fullPage: false });
  await panel.getByRole('button', { name: 'Save appearance' }).click();
  await page.reload();
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Unlock', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'sepia');
  await expect(page.locator('html')).toHaveAttribute('data-accent', 'rose');
});
