import { expect, test, type Page } from '@playwright/test';

const PASSWORD = 'phase6b-password-123';
async function boot(page: Page) {
  await page.goto('/');
  await page.getByLabel('Password (12+ characters)').fill(PASSWORD);
  await page.getByLabel('Confirm password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create vault' }).click();
  const key = (await page.getByTestId('recovery-key').textContent())?.trim() ?? '';
  await page.getByLabel('Type the key again to continue').fill(key);
  await page.getByRole('button', { name: /I saved it/ }).click();
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Journal', exact: true }).click();
}

test('phase 6B: shortcuts, search shortcut, writing preferences persist', async ({ page }) => {
  await boot(page);
  await page.getByRole('button', { name: 'Keyboard shortcuts' }).click();
  const dialog = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('Ctrl/Cmd + K')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);

  await page.keyboard.press('Control+k');
  await expect(page.getByLabel('Search entries')).toBeFocused();

  await page.getByRole('button', { name: 'Focus mode' }).click();
  await page.getByLabel('Writing width').selectOption('narrow');
  await page.getByLabel('Font size').fill('20');
  await page.getByLabel('Line spacing').selectOption('1.75');
  await expect(page.locator('html')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.reload();
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Unlock', exact: true }).click();
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Journal', exact: true }).click();
  await page.getByRole('button', { name: 'Focus mode' }).click();
  await expect(page.getByLabel('Writing width')).toHaveValue('narrow');
  await expect(page.getByLabel('Font size')).toHaveValue('20');
  await expect(page.getByLabel('Line spacing')).toHaveValue('1.75');
});
