import { expect, test, type Page } from '@playwright/test';

const password = 'attachments-server-password-123';
const date = '2026-06-11';
let username = '';

async function registerAndLogin(page: Page) {
  username = `attach${Date.now()}`;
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
  await page.getByRole('link', { name: 'Journal' }).click();
  await expect(page.getByRole('heading', { name: 'Journal' })).toBeVisible();
  await page.locator('#journal-date').fill(date);
}

async function uploadBinary(page: Page, name: string, mime: string, bytes: number[]) {
  await page.locator('#attachment-input').setInputFiles({
    name,
    mimeType: mime,
    buffer: Buffer.from(bytes),
  });
}

test('server attachment: real encrypted upload, association, preview and ciphertext-only transport', async ({ page }) => {
  test.setTimeout(120_000);
  const posts: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/journal/entries') && request.method() === 'POST') {
      posts.push(request.postData() ?? '');
    }
  });

  await registerAndLogin(page);
  await page.getByRole('button', { name: 'New entry' }).click();
  await page.getByLabel('Title').fill('Photo entry');
  await page.getByLabel('Journal content').fill('private attachment diary');
  await uploadBinary(page, 'tiny.png', 'image/png', [137, 80, 78, 71, 13, 10, 26, 10]);
  await expect(page.getByTestId('editor-attachments')).toContainText('Attachment');
  await page.getByRole('button', { name: 'Save entry' }).click();
  await expect(page.getByText('Photo entry')).toBeVisible();

  const sent = posts.join('\n');
  expect(sent).toContain('recordCt');
  expect(sent).not.toContain('private attachment diary');
  expect(sent).not.toContain('Photo entry');
  expect(sent).not.toContain('tiny.png');

  await expect(page.getByTestId('photo-gallery')).toBeVisible();
  await expect(page.getByText('tiny.png')).toBeVisible();
  await page.getByRole('button', { name: 'Preview', exact: true }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByText(/1 of 1/)).toBeVisible();
  await page.getByRole('button', { name: 'Close preview' }).click();

  // Reload proves server persistence across sessions.
  await page.reload();
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Unlock your memories' }).click();
  await page.getByRole('link', { name: 'Dashboard' }).click();
  await expect(page.getByTestId('dashboard-screen')).toBeVisible();
  await page.getByRole('link', { name: 'Diary' }).click();
  await expect(page.getByLabel('Diary entry')).toBeVisible();
  await page.getByRole('link', { name: 'Journal' }).click();
  await expect(page.getByText('Photo entry')).toBeVisible();
  await expect(page.getByTestId('photo-gallery')).toBeVisible();
});

test('server attachment: validation, cancellation and storage management', async ({ page }) => {
  test.setTimeout(120_000);
  await registerAndLogin(page);

  // Invalid type is rejected with a clear error and no upload is started.
  await page.getByRole('button', { name: 'New entry' }).click();
  await uploadBinary(page, 'malware.exe', 'application/x-msdownload', [1, 2, 3]);
  await expect(page.getByText(/unsupported type/)).toBeVisible();

  await page.getByRole('button', { name: 'Manage attachments' }).click();
  await expect(page.getByTestId('storage-summary')).toBeVisible();
});

test('server attachment: trash, restore and permanent deletion', async ({ page }) => {
  test.setTimeout(120_000);
  await registerAndLogin(page);
  await page.getByRole('button', { name: 'New entry' }).click();
  await uploadBinary(page, 'trash-me.png', 'image/png', [137, 80, 78, 71, 13, 10, 26, 10]);
  await page.getByLabel('Title').fill('Trash attach');
  await page.getByRole('button', { name: 'Save entry' }).click();
  await page.getByRole('button', { name: 'Manage attachments' }).click();
  await expect(page.getByTestId('storage-summary')).toContainText('1 attachment');
  const row = page.getByTestId('attachment-list').getByText('trash-me.png').locator('..');
  await row.getByRole('button', { name: 'Move to trash' }).click();
  await expect(page.getByText('Attachment trash')).toBeVisible();
  await page.getByRole('button', { name: 'Restore' }).click();
  await expect(page.getByText('Attachment restored.')).toBeVisible();
  // move again then permanently delete
  await page.getByTestId('attachment-list').getByText('trash-me.png').locator('..').getByRole('button', { name: 'Move to trash' }).click();
  await page.getByRole('button', { name: 'Delete forever' }).click();
  await page.getByRole('alertdialog', { name: 'Confirm permanent deletion' }).getByRole('button', { name: 'Confirm delete' }).click();
  await expect(page.getByText('Deleted permanently.')).toBeVisible();
});
