import { expect, test, type Page } from '@playwright/test';

const PASSWORD_A = 'phase0-vault-a-password';
const PASSWORD_B = 'phase0-vault-b-password';
const SECRET_A = 'phase0-secret-in-diary-a';
const IMPORT_SECRET = 'phase0-import-plaintext-marker';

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

async function hideAndLock(page: Page) {
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
  });
  await expect(page.getByRole('button', { name: 'Unlock', exact: true })).toBeVisible();
}

const nav = (page: Page) => page.getByRole('navigation', { name: 'Main navigation' });

async function saveDiary(page: Page, text: string) {
  // The first edit can be consumed by the post-load skip; a second edit arms the debounced write.
  await page.waitForTimeout(400);
  await page.getByLabel('Diary entry').fill(`${text}-temp`);
  await page.waitForTimeout(300);
  await page.getByLabel('Diary entry').fill(text);
  await page.waitForTimeout(1200);
  await expect(page.getByLabel('Diary entry')).toHaveValue(text);
}

test('auto-lock covers Data and Diagnostics and clears transient plaintext', async ({ page }) => {
  await page.goto('/');
  await createVault(page, PASSWORD_A);

  await nav(page).getByRole('button', { name: 'Diary', exact: true }).click();
  await saveDiary(page, SECRET_A);
  await expect(page.getByTestId('save-status')).toHaveText('Saved');

  await nav(page).getByRole('button', { name: 'Data', exact: true }).click();
  await page.getByLabel('Import text').fill(IMPORT_SECRET);
  await expect(page.getByLabel('Import text')).toHaveValue(IMPORT_SECRET);

  await hideAndLock(page);
  expect(await page.locator('body').innerText()).not.toContain(SECRET_A);
  expect(await page.locator('body').innerText()).not.toContain(IMPORT_SECRET);

  await unlock(page, PASSWORD_A);
  await nav(page).getByRole('button', { name: 'Data', exact: true }).click();
  await expect(page.getByLabel('Import text')).toHaveValue('');

  // Diagnostics is an unlocked screen too, and its output must not survive a lock.
  await nav(page).getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByText(/long-press for diagnostics/).dispatchEvent('pointerdown');
  await page.waitForTimeout(950);
  await page.getByText(/long-press for diagnostics/).dispatchEvent('pointerup');
  await expect(page.getByTestId('diagnostics-output')).toBeVisible();
  await hideAndLock(page);
  await unlock(page, PASSWORD_A);
  expect(await page.locator('body').innerText()).not.toContain('Argon2id KAT');
});

test('vault switching clears pending state and keeps vaults isolated', async ({ page }) => {
  await page.goto('/');
  await createVault(page, PASSWORD_A);
  await nav(page).getByRole('button', { name: 'Diary', exact: true }).click();
  await saveDiary(page, SECRET_A);
  await expect(page.getByTestId('save-status')).toHaveText('Saved');

  // A second, independent vault must never show the first vault's decrypted text.
  await page.getByRole('button', { name: 'New vault' }).click();
  await createVault(page, PASSWORD_B);
  await nav(page).getByRole('button', { name: 'Diary', exact: true }).click();
  await expect(page.getByLabel('Diary entry')).toHaveValue('');
  expect(await page.locator('body').innerText()).not.toContain(SECRET_A);

  // Switching back restores only encrypted, persisted content.
  await page.getByRole('button', { name: 'Lock vault' }).click();
  const options = page.locator('#vault-select option');
  const firstId = (await options.nth(0).getAttribute('value'))!;
  const secondId = (await options.nth(1).getAttribute('value'))!;
  const currentId = await page.locator('#vault-select').inputValue();
  const oldId = currentId === firstId ? secondId : firstId;
  await page.locator('#vault-select').selectOption(oldId);
  await unlock(page, PASSWORD_A);
  await nav(page).getByRole('button', { name: 'Diary', exact: true }).click();
  await expect(page.getByLabel('Diary entry')).toHaveValue(SECRET_A);
});
