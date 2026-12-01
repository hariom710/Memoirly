import { expect, test, type Page } from '@playwright/test';

const password = 'journal-server-password-123';
const date = '2026-05-06';

async function registerAndLogin(page: Page) {
  const username = `journal${Date.now()}`;
  await page.goto('/register');
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByLabel('Confirm password').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('Save your recovery key')).toBeVisible();
  await page.getByRole('button', { name: /I saved it/ }).click();

  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Unlock your memories' }).click();
  await expect(page.getByLabel('Diary entry')).toBeVisible();
}

test('server journal: parity, ciphertext-only transport, revisions and trash', async ({ page }) => {
  test.setTimeout(120_000);
  const posts: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/journal/entries') && request.method() === 'POST') {
      posts.push(request.postData() ?? '');
    }
  });

  await registerAndLogin(page);
  await page.getByRole('link', { name: 'Journal' }).click();
  await expect(page.getByRole('heading', { name: 'Journal' })).toBeVisible();
  await page.locator('#journal-date').fill(date);

  await page.getByRole('button', { name: 'New entry' }).click();
  await page.getByLabel('Title').fill('Server morning');
  await page.getByLabel('Journal content').fill('a server private thought');
  await page.getByLabel('Tags (comma separated)').fill('private, calm');
  await page.getByRole('button', { name: 'Save entry' }).click();
  await expect(page.getByText('Server morning')).toBeVisible();

  await page.getByRole('button', { name: 'New entry' }).click();
  await page.getByLabel('Title').fill('Server evening');
  await page.getByLabel('Journal content').fill('a second private thought');
  await page.getByRole('button', { name: 'Save entry' }).click();
  await expect(page.getByText('Server evening')).toBeVisible();

  expect(posts.join('\n')).not.toContain('a server private thought');
  expect(posts.join('\n')).not.toContain('Server morning');

  await page.getByLabel('Search entries').fill('private thought');
  await page.getByRole('button', { name: 'Search' }).click();
  await expect(page.getByText('Server morning')).toBeVisible();
  await expect(page.getByText('Server evening')).toBeVisible();

  await page.getByRole('button', { name: 'Edit' }).first().click();
  await page.getByLabel('Journal content').fill('an edited private thought');
  await page.getByRole('button', { name: 'Save entry' }).click();
  await expect(page.getByText('Entry saved.')).toBeVisible();
  await page.getByRole('button', { name: 'History' }).first().click();
  await expect(page.getByText('Revision history')).toBeVisible();
  await page.getByRole('button', { name: 'Restore' }).first().click();
  await expect(page.getByText(/a server private thought/)).toBeVisible();

  await page.getByRole('button', { name: 'Move to trash' }).first().click();
  await page.getByRole('button', { name: 'Refresh trash' }).click();
  await expect(page.getByText('Server morning')).toBeVisible();
  await page.getByRole('button', { name: 'Restore' }).first().click();
  await expect(page.getByText('Server morning')).toBeVisible();
});

test('server templates are ciphertext-only and reusable', async ({ page }) => {
  test.setTimeout(120_000);
  const posts: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/journal/templates') && request.method() === 'POST') {
      posts.push(request.postData() ?? '');
    }
  });
  await registerAndLogin(page);
  await page.getByRole('link', { name: 'Journal' }).click();
  await expect(page.getByText('Gratitude')).toBeVisible();

  await page.getByRole('button', { name: 'New template' }).click();
  await page.getByLabel('Template name').fill('Server private template');
  await page.getByLabel('Template body').fill('## Server private\n\nremember this detail');
  await page.getByRole('button', { name: 'Save template' }).click();
  await expect(page.getByText('Server private template')).toBeVisible();
  expect(posts.join('\n')).not.toContain('remember this detail');
  expect(posts.join('\n')).not.toContain('Server private template');

  await page.getByRole('button', { name: 'Use template' }).last().click();
  await expect(page.getByLabel('Journal content')).toContainText('remember this detail');
});
