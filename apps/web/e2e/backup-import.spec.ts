import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const password = 'backup-e2e-password-123!';

async function registerAndLogin(page: Page) {
  const username = `bk${Date.now()}${Math.floor(Math.random() * 1000)}`;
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
  await page.getByRole('link', { name: 'Dashboard' }).click();
  await expect(page.getByTestId('dashboard-screen')).toBeVisible();
  await page.getByRole('link', { name: 'Diary' }).click();
  await expect(page.getByLabel('Diary entry')).toBeVisible();
  return username;
}

async function writeEntry(page: Page, text: string) {
  const saved = page.waitForResponse(
    (r) => r.url().includes('/api/entries/') && r.request().method() === 'PUT' && r.ok(),
    { timeout: 30000 },
  );
  await page.getByLabel('Diary entry').fill(text);
  await saved;
  await page.waitForTimeout(1000);
}

async function exportEncrypted(page: Page) {
  const waiting = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export memoir' }).click();
  const download = await waiting;
  const path = await download.path();
  expect(path).not.toBeNull();
  return {
    filename: download.suggestedFilename(),
    text: await readFile(path!, 'utf8'),
  };
}

const fileInput = (page: Page) => page.getByLabel('Backup file');

test('encrypted export imports into a fresh account; readable export stays explicit', async ({ page, context }) => {
  test.setTimeout(120_000);
  const text = `secret backup line ${Date.now()}`;
  await registerAndLogin(page);
  await writeEntry(page, text);

  await page.getByRole('link', { name: 'Settings' }).click();
  const backup = await exportEncrypted(page);
  const parsed = JSON.parse(backup.text) as {
    kind: string;
    formatVersion: number;
    envelope: { wrappedDek: string };
    entries: Array<{ contentCt: string }>;
  };
  expect(backup.filename).toMatch(/-encrypted\.json$/);
  expect(parsed.kind).toBe('encrypted');
  expect(parsed.formatVersion).toBe(1);
  expect(parsed.envelope.wrappedDek).toBeTruthy();
  expect(backup.text).not.toContain(text);
  expect(parsed.entries[0]?.contentCt).not.toContain(text);

  // The plaintext option is separate and explicitly warned about.
  await expect(page.getByText(/writes your diary in plain text/)).toBeVisible();
  const readableWait = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export as readable text' }).click();
  const readablePath = await (await readableWait).path();
  expect(await readFile(readablePath!, 'utf8')).toContain(text);

  // Fresh account with a different vault: import and decrypt with the backup password.
  const fresh = await context.newPage();
  await registerAndLogin(fresh);
  await fresh.getByRole('link', { name: 'Settings' }).click();
  await fileInput(fresh).setInputFiles({
    name: 'backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(backup.text),
  });
  await expect(fresh.getByRole('status')).toContainText('1 to add');
  await fresh.getByLabel('Backup password or recovery key').fill(password);
  await fresh.getByRole('button', { name: 'Import entries' }).click();
  await expect(fresh.getByRole('status')).toContainText('Imported 1 added');
  await fresh.goBack();
  await expect(fresh.getByLabel('Diary entry')).toHaveValue(text);
});

test('rejects a tampered encrypted backup', async ({ page }) => {
  test.setTimeout(120_000);
  await registerAndLogin(page);
  await writeEntry(page, `tamper target ${Date.now()}`);
  await page.getByRole('link', { name: 'Settings' }).click();
  const backup = await exportEncrypted(page);
  const tampered = JSON.parse(backup.text) as {
    entries: Array<{ contentCt: string }>;
  };
  tampered.entries[0]!.contentCt = 'Y2hhbmdlZGNpcGhlcnRleHQ';
  await fileInput(page).setInputFiles({
    name: 'tampered.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(tampered)),
  });
  await expect(page.getByRole('status')).toContainText(/1 to (add|change)/);
  await page.getByLabel('Backup password or recovery key').fill(password);
  await page.getByRole('button', { name: 'Import entries' }).click();
  await expect(page.getByRole('status')).toContainText(/Could not import|Wrong backup|file was changed/i);
});

test('rejects a wrong-format file', async ({ page }) => {
  await registerAndLogin(page);
  await page.getByRole('link', { name: 'Settings' }).click();
  await fileInput(page).setInputFiles({
    name: 'wrong.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ date: '2026-11-29', content: 'plaintext' })),
  });
  await expect(page.getByRole('status')).toContainText(/Not a Memoirly encrypted backup/);
  await expect(page.getByRole('button', { name: 'Import entries' })).toHaveCount(0);
});

test('rejects an oversized file', async ({ page }) => {
  await registerAndLogin(page);
  await page.getByRole('link', { name: 'Settings' }).click();
  // Configurable cap keeps the test small while enforcing the same code path.
  await page.evaluate(() => localStorage.setItem('memoirly-max-backup-bytes', String(6 * 1024 * 1024)));
  await fileInput(page).setInputFiles({
    name: 'huge.json',
    mimeType: 'application/json',
    buffer: Buffer.alloc(6 * 1024 * 1024 + 1, 0x20),
  });
  await expect(page.getByRole('status')).toContainText(/too large/);
  await expect(page.getByRole('button', { name: 'Import entries' })).toHaveCount(0);
});
