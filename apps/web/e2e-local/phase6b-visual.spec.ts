import { expect, test, type Page } from '@playwright/test';
const PASSWORD = 'phase6b-visual-password-123';
async function boot(page: Page) {
  await page.goto('/');
  await page.getByLabel('Password (12+ characters)').fill(PASSWORD);
  await page.getByLabel('Confirm password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create vault' }).click();
  const key = (await page.getByTestId('recovery-key').textContent())?.trim() ?? '';
  await page.getByLabel('Type the key again to continue').fill(key);
  await page.getByRole('button', { name: /I saved it/ }).click();
}
const nav = (page: Page, name: string) => page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name, exact: true });

test('phase 6B polished screens: journal, trackers, collections, capsules', async ({ page }) => {
  await boot(page);
  for (const [name, file] of [['Journal', 'journal'], ['Trackers', 'trackers'], ['Collections', 'collections'], ['Time Capsules', 'capsules'], ['Settings', 'settings']] as const) {
    await nav(page, name).click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `test-results/p6b-local-${file}.png`, fullPage: false });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    expect(overflow, `overflow on ${name}`).toBe(false);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await nav(page, 'Journal').click();
  await page.screenshot({ path: 'test-results/p6b-local-journal-mobile.png', fullPage: false });
});
