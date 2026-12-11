import { expect, test, type Page } from '@playwright/test';
const password = 'phase6b-visual-server-123';
async function boot(page: Page) {
  const username = `p6b${Date.now()}`;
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
  await page.getByTestId('onboarding').waitFor({ state: 'visible' });
  await page.getByRole('button', { name: 'Skip' }).click();
}
test('phase 6B polished server screens and responsive review', async ({ page }) => {
  test.setTimeout(120_000);
  await boot(page);
  for (const [name, file] of [['Dashboard', 'dashboard'], ['Journal', 'journal'], ['Trackers', 'trackers'], ['Collections', 'collections'], ['Time Capsules', 'capsules']] as const) {
    await page.getByRole('link', { name, exact: true }).click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `test-results/p6b-server-${file}.png`, fullPage: false });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    expect(overflow, `overflow on ${name}`).toBe(false);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  const toggle = page.getByRole('button', { name: 'Toggle navigation' });
  const nav = page.getByRole('navigation', { name: 'Main navigation' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(nav).toBeVisible();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(nav).toBeHidden();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(nav).toBeVisible();
  await nav.getByRole('link', { name: 'Dashboard', exact: true }).click();
  await expect(page.getByTestId('dashboard-screen')).toBeVisible();
  await page.waitForTimeout(600); // let entrance motion settle before capture
  await page.screenshot({ path: 'test-results/p6b-server-dashboard-mobile.png', fullPage: false });
});
