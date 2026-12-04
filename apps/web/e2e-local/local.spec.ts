import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const firstPassword = 'local-mode-password-123';
const freshPassword = 'fresh-install-password-123';
const date = '2026-02-10';
const diaryText = 'local mode secret entry';

async function createVault(page: Page, password: string) {
  await page.getByLabel('Password (12+ characters)').fill(password);
  await page.getByLabel('Confirm password').fill(password);
  await page.getByRole('button', { name: 'Create vault' }).click();
  const key = (await page.getByTestId('recovery-key').innerText()).trim();
  await page.getByLabel('Type the key again to continue').fill(key);
  await page.getByRole('button', { name: 'I saved it — continue' }).click();
  await expect(page.getByText('Dashboard preferences')).toBeVisible();
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Diary', exact: true }).click();
  await expect(page.getByLabel('Diary entry')).toBeVisible();
  return key;
}

async function lock(page: Page) {
  await page.getByRole('button', { name: 'Lock vault' }).click();
  await expect(page.getByRole('button', { name: 'Unlock', exact: true })).toBeVisible();
}

async function unlock(page: Page, password: string) {
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Unlock', exact: true }).click();
  await expect(page.getByText('Dashboard preferences')).toBeVisible();
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Diary', exact: true }).click();
  await expect(page.getByLabel('Diary entry')).toBeVisible();
}

async function showDate(page: Page) {
  await page.getByLabel('Date').fill(date);
}

test('local mode full lifecycle with zero API requests', async ({ page, context }) => {
  test.setTimeout(120_000);
  const apiRequests: string[] = [];
  const external: string[] = [];
  page.on('request', (request) => {
    const url = request.url();
    if (url.includes('/api/')) apiRequests.push(url);
    if (!url.startsWith('http://localhost:4174/') && !url.startsWith('data:')) external.push(url);
  });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Create a local vault/ })).toBeVisible();
  const recoveryKey = await createVault(page, firstPassword);

  await page.getByLabel('Date').fill(date);
  await page.getByLabel('Diary entry').fill(diaryText);
  await page.getByLabel('Food log').fill('local food');
  await expect(page.getByTestId('save-status')).toHaveText('Saved', { timeout: 10_000 });
  await page.waitForTimeout(1200);

  await lock(page);
  await unlock(page, firstPassword);
  await showDate(page);
  await expect(page.getByLabel('Diary entry')).toHaveValue(diaryText);

  await page.reload();
  await expect(page.getByRole('button', { name: 'Unlock', exact: true })).toBeVisible();
  await unlock(page, firstPassword);
  await showDate(page);
  await expect(page.getByLabel('Diary entry')).toHaveValue(diaryText);

  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByLabel('Current password').fill(firstPassword);
  await page.getByLabel('New password').fill('changed-local-password-123');
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByRole('status')).toContainText('Password changed');
  await lock(page);
  await page.getByLabel('Password', { exact: true }).fill(firstPassword);
  await page.getByRole('button', { name: 'Unlock', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Incorrect password');
  await unlock(page, 'changed-local-password-123');

  await lock(page);
  await page.getByLabel('Recovery key').fill(recoveryKey);
  await page.getByRole('button', { name: 'Unlock with recovery key' }).click();
  await expect(page.getByText('Dashboard preferences')).toBeVisible();
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Diary', exact: true }).click();
  await expect(page.getByLabel('Diary entry')).toBeVisible();
  await showDate(page);
  await expect(page.getByLabel('Diary entry')).toHaveValue(diaryText);

  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Settings', exact: true }).click();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export encrypted backup' }).click();
  const download = await downloadPromise;
  const backup = await readFile((await download.path())!, 'utf8');
  expect(backup).toContain('"formatVersion":1');
  expect(backup).not.toContain(diaryText);

  await page.getByLabel('Delete vault (type DELETE and enter password)').fill('DELETE');
  await page.getByLabel('Delete password').fill('changed-local-password-123');
  await page.getByRole('button', { name: 'Delete vault' }).click();
  await expect(page.getByRole('heading', { name: /Create a local vault/ })).toBeVisible();

  await createVault(page, freshPassword);
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Settings', exact: true }).click();
  await page.locator('#backup-file').setInputFiles({
    name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(backup),
  });
  await page.getByLabel('Backup password').fill('changed-local-password-123');
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await expect(page.getByText(/Add 1, change 0/)).toBeVisible();
  await page.getByRole('button', { name: 'Import now' }).click();
  await expect(page.getByRole('status')).toContainText('Imported: 1 added');
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Diary', exact: true }).click();
  await showDate(page);
  await expect(page.getByLabel('Diary entry')).toHaveValue(diaryText);

  expect(apiRequests).toEqual([]);
  expect(external).toEqual([]);

  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Settings', exact: true }).click();
  const version = page.getByText(/long-press for diagnostics/);
  await version.dispatchEvent('pointerdown');
  await page.waitForTimeout(900);
  await version.dispatchEvent('pointerup');
  await expect(page.getByTestId('diagnostics-output')).toContainText('Argon2id KAT: PASS');
  await expect(page.getByTestId('diagnostics-output')).toContainText('VaultStore contract: PASS');
  await context.close();
});
