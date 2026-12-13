import { expect, test, type Page } from '@playwright/test';

const password = 'nlp-server-password-123';

async function registerAndEnableNlp(page: Page) {
  const username = `nlp${Date.now()}`;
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
  await page.getByRole('link', { name: 'Settings' }).click();
  for (const feature of ['spelling', 'sentiment', 'summaries', 'tags', 'search', 'related']) {
    await page.getByTestId(`nlp-toggle-${feature}`).check();
  }
  await page.getByRole('link', { name: 'Journal' }).click();
}

test('server NLP: opt-in features, ciphertext-only writes and no external services', async ({ page }) => {
  test.setTimeout(180_000);
  const writes: string[] = [];
  const external: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/journal/entries') && request.method() === 'POST') writes.push(request.postData() ?? '');
    const url = request.url();
    if (!url.startsWith('http://localhost') && !url.startsWith('data:')) external.push(url);
  });

  await registerAndEnableNlp(page);
  await page.getByRole('button', { name: 'New entry' }).click();
  await page.getByLabel('Title').fill('Server NLP entry');
  await page.getByLabel('Journal content').fill('I felt grateful and wonderful about the morning coffee and the park. Gratitude journal morning coffee walk.');
  await page.getByRole('button', { name: 'Emotional tone' }).click();
  await expect(page.getByTestId('tone-result')).toBeVisible();
  await page.getByRole('button', { name: 'Summarize' }).click();
  await expect(page.getByTestId('summary-result')).toBeVisible();
  await page.getByTestId('summary-result').getByRole('button', { name: 'Dismiss' }).click();
  await page.getByRole('button', { name: 'Save entry' }).click();
  await expect(page.getByText('Server NLP entry')).toBeVisible();

  await page.getByRole('button', { name: 'New entry' }).click();
  await page.getByLabel('Title').fill('Server related entry');
  await page.getByLabel('Journal content').fill('Gratitude journal morning coffee walk and a peaceful park.');
  await page.getByRole('button', { name: 'Save entry' }).click();
  await expect(page.getByText('Server related entry')).toBeVisible();

  expect(writes.join(' ')).not.toContain('grateful');
  expect(writes.join(' ')).not.toContain('wonderful');
  await page.getByLabel('Search entries').fill('gratitude coffee');
  await page.getByRole('button', { name: 'Search' }).click();
  await expect(page.getByText('Server NLP entry')).toBeVisible();
  await page.getByRole('button', { name: /^Actions for/ }).first().click();
  await page.getByRole('menuitem', { name: 'Related memories' }).click();
  await expect(page.getByTestId('related-memories')).toBeVisible();
  expect(external).toEqual([]);
});
