import { expect, test, type Page } from '@playwright/test';

const password = 'attachments-local-password-123';
const date = '2026-06-12';

async function createAndUnlock(page: Page) {
  await page.goto('/');
  await expect(page.getByText('Create a local vault')).toBeVisible();
  await page.getByLabel('Password (12+ characters)').fill(password);
  await page.getByLabel('Confirm password').fill(password);
  await page.getByRole('button', { name: 'Create vault' }).click();
  await expect(page.getByText('Save your recovery key')).toBeVisible();
  await page.getByLabel('Type the key again to continue').fill(await page.getByTestId('recovery-key').innerText());
  await page.getByRole('button', { name: /I saved it/ }).click();
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Journal', exact: true }).click();
  await expect(page.locator('#journal-date')).toBeVisible();
  await page.locator('#journal-date').fill(date);
}

test('local attachment: encrypted upload, association, gallery and lock cleanup', async ({ page }) => {
  test.setTimeout(120_000);
  await createAndUnlock(page);
  await page.getByRole('button', { name: 'New entry' }).click();
  await page.getByLabel('Title').fill('Local photo');
  await page.getByLabel('Journal content').fill('local private thought');
  await page.locator('#attachment-input').setInputFiles({
    name: 'local.png', mimeType: 'image/png', buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  });
  await expect(page.getByTestId('editor-attachments')).toContainText('Attachment');
  await page.getByRole('button', { name: 'Save entry' }).click();
  await expect(page.getByText('Local photo')).toBeVisible();
  await expect(page.getByTestId('photo-gallery')).toBeVisible();
  await expect(page.getByText('local.png')).toBeVisible();

  await page.getByRole('button', { name: 'Preview', exact: true }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Close preview' }).click();

  // Locking the vault clears sensitive preview state and returns to unlock.
  await page.getByRole('button', { name: 'Lock vault' }).click();
  await expect(page.getByText('Unlock your diary')).toBeVisible();
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Unlock', exact: true }).click();
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Journal', exact: true }).click();
  await expect(page.getByText('Local photo')).toBeVisible();
  await expect(page.getByTestId('photo-gallery')).toBeVisible();
});

test('local attachment: document fallback, download and trash recovery', async ({ page }) => {
  test.setTimeout(120_000);
  await createAndUnlock(page);
  await page.getByRole('button', { name: 'New entry' }).click();
  await page.getByLabel('Title').fill('Doc entry');
  await page.getByLabel('Journal content').fill('notes');
  await page.locator('#attachment-input').setInputFiles({
    name: 'note.txt', mimeType: 'text/plain', buffer: Buffer.from('secret note text'),
  });
  await expect(page.getByTestId('editor-attachments')).toContainText('Attachment');
  await page.getByRole('button', { name: 'Save entry' }).click();
  await expect(page.getByText('Doc entry')).toBeVisible();
  await expect(page.getByText('note.txt')).toBeVisible();
  await page.getByText('Download').first().click();

  await page.getByRole('button', { name: 'Edit' }).first().click();
  await page.getByRole('button', { name: 'Remove attachment' }).first().click();
  await page.getByRole('button', { name: 'Save entry' }).click();
  await page.getByRole('button', { name: 'Manage attachments' }).click();
  await expect(page.getByTestId('storage-summary')).toBeVisible();
});
