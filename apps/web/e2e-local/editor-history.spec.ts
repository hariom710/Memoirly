import { expect, test, type Page } from '@playwright/test';

const PASSWORD_A = 'history-a-password-123';
const PASSWORD_B = 'history-b-password-123';
const SAVED_SECRET = 'vault-a-saved-secret';
const UNSAVED_SECRET = 'vault-a-unsaved-undo-secret';

async function createVault(page: Page, password: string) {
  await page.getByLabel('Password (12+ characters)').fill(password);
  await page.getByLabel('Confirm password').fill(password);
  await page.getByRole('button', { name: 'Create vault' }).click();
  const key = (await page.getByTestId('recovery-key').innerText()).trim();
  await page.getByLabel('Type the key again to continue').fill(key);
  await page.getByRole('button', { name: 'I saved it — continue' }).click();
  await expect(page.getByText('Dashboard preferences')).toBeVisible();
}

async function unlock(page: Page, password: string) {
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Unlock', exact: true }).click();
  await expect(page.getByText('Dashboard preferences')).toBeVisible();
}

const nav = (page: Page) => page.getByRole('navigation', { name: 'Main navigation' });

async function undoAndRedo(page: Page) {
  const editor = page.locator('.prose-editor');
  await editor.click();
  for (let i = 0; i < 5; i += 1) await page.keyboard.press('Control+z');
  for (let i = 0; i < 5; i += 1) await page.keyboard.press('Control+Shift+z');
  return editor.innerText();
}

test('real editor history cannot undo or redo to plaintext after lock or vault switch', async ({ page }) => {
  await page.goto('/');
  await createVault(page, PASSWORD_A);

  await nav(page).getByRole('button', { name: 'Journal', exact: true }).click();
  await page.getByRole('button', { name: 'New entry' }).click();
  await page.getByLabel('Title').fill('History closure');
  await page.locator('.prose-editor').click();
  await page.keyboard.type(SAVED_SECRET);
  await page.getByRole('button', { name: 'Save entry' }).click();
  await expect(page.getByText(SAVED_SECRET).first()).toBeVisible();

  // Reopen and add an unsaved secret: this lives only in the editor's undo history.
  await page.getByRole('button', { name: 'Edit' }).first().click();
  await page.locator('.prose-editor').click();
  await page.keyboard.press('End');
  await page.keyboard.type(` ${UNSAVED_SECRET}`);
  await expect(page.locator('.prose-editor')).toContainText(UNSAVED_SECRET);

  await page.getByRole('button', { name: 'Lock vault' }).click();
  await expect(page.getByRole('button', { name: 'Unlock', exact: true })).toBeVisible();
  expect(await page.locator('body').innerText()).not.toContain(UNSAVED_SECRET);

  await unlock(page, PASSWORD_A);
  await nav(page).getByRole('button', { name: 'Journal', exact: true }).click();
  await page.getByRole('button', { name: 'Edit' }).first().click();
  const afterUnlock = await undoAndRedo(page);
  expect(afterUnlock).not.toContain(UNSAVED_SECRET);

  // Switch to an independent vault and repeat: no previous vault text in history.
  await page.getByRole('button', { name: 'Lock vault' }).click();
  await page.getByRole('button', { name: 'New vault' }).first().click();
  await createVault(page, PASSWORD_B);
  await nav(page).getByRole('button', { name: 'Journal', exact: true }).click();
  await page.getByRole('button', { name: 'New entry' }).click();
  const afterSwitch = await undoAndRedo(page);
  expect(afterSwitch).not.toContain(UNSAVED_SECRET);
  expect(afterSwitch).not.toContain(SAVED_SECRET);
});
