import { expect, test } from '@playwright/test';

const password = 'nlp-local-password-123';

async function createVaultAndEnableNlp(page: import('@playwright/test').Page) {
  await page.goto('/');
  await page.getByLabel('Password (12+ characters)').fill(password);
  await page.getByLabel('Confirm password').fill(password);
  await page.getByRole('button', { name: 'Create vault' }).click();
  const key = (await page.getByTestId('recovery-key').innerText()).trim();
  await page.getByLabel('Type the key again to continue').fill(key);
  await page.getByRole('button', { name: /I saved it/ }).click();

  const nav = page.getByRole('navigation', { name: 'Main navigation' });
  await nav.getByRole('button', { name: 'Settings' }).click();
  for (const feature of ['spelling', 'sentiment', 'summaries', 'tags', 'search', 'related', 'language']) {
    const toggle = page.getByTestId(`nlp-toggle-${feature}`);
    if (!(await toggle.isChecked())) await toggle.check();
  }
  await expect(page.getByTestId('nlp-settings')).toBeVisible();
  await nav.getByRole('button', { name: 'Journal', exact: true }).click();
}

test('local NLP: spelling, tags, tone, summary, ranked search and related memories are opt-in and client-side', async ({ page }) => {
  test.setTimeout(180_000);
  const external: string[] = [];
  page.on('request', (request) => {
    const url = request.url();
    if (!url.startsWith('http://localhost') && !url.startsWith('file:') && !url.startsWith('data:')) external.push(url);
  });

  await createVaultAndEnableNlp(page);

  await page.getByRole('button', { name: 'New entry' }).click();
  await page.getByLabel('Title').fill('Gratitude morning');
  await page.getByLabel('Journal content').fill('I went to teh park. The park was wonderful and sunny. I felt grateful. Then I came home. Home was quiet and peaceful. Gratitude journal morning coffee walk.');
  await page.getByLabel('Tags (comma separated)').fill('gratitude');

  // Spelling: check whole entry, explicit accept only.
  await page.getByTestId('spell-check-button').click();
  await expect(page.getByTestId('spelling-panel')).toBeVisible();
  await expect(page.getByText(/possible word|possible words/)).toBeVisible();
  const before = await page.getByLabel('Journal content').innerText();
  await page.getByRole('button', { name: 'Dismiss' }).first().click();
  expect(await page.getByLabel('Journal content').innerText()).toBe(before);

  // Tags: explicit selection only, excludes existing tag 'gratitude'.
  await page.getByLabel('Tags (comma separated)').focus();
  await expect(page.getByTestId('tag-suggestions')).toBeVisible();
  const tagsBefore = await page.getByLabel('Tags (comma separated)').inputValue();
  await page.getByTestId('tag-suggestions').locator('button').first().click();
  expect(await page.getByLabel('Tags (comma separated)').inputValue()).not.toBe(tagsBefore);
  expect(await page.getByLabel('Tags (comma separated)').inputValue()).toContain('gratitude');

  // Tone: uncertainty and no diagnosis language.
  await page.getByRole('button', { name: 'Emotional tone' }).click();
  await expect(page.getByTestId('tone-result')).toBeVisible();
  await expect(page.getByTestId('tone-result')).toContainText(/not a diagnosis|rough/);

  // Summary: displayed without editing the original, dismissible.
  const original = await page.getByLabel('Journal content').innerText();
  await page.getByRole('button', { name: 'Summarize' }).click();
  await expect(page.getByTestId('summary-result')).toBeVisible();
  expect(await page.getByLabel('Journal content').innerText()).toBe(original);
  await page.getByTestId('summary-result').getByRole('button', { name: 'Dismiss' }).click();

  await page.getByRole('button', { name: 'Save entry' }).click();
  await expect(page.getByText('Gratitude morning')).toBeVisible();

  await page.getByRole('button', { name: 'New entry' }).click();
  await page.getByLabel('Title').fill('Another gratitude note');
  await page.getByLabel('Journal content').fill('Gratitude journal morning coffee walk and a peaceful park.');
  await page.getByRole('button', { name: 'Save entry' }).click();
  await expect(page.getByText('Another gratitude note')).toBeVisible();

  // Ranked search returns the matching entry.
  await page.getByLabel('Search entries').fill('gratitude coffee');
  await page.getByRole('button', { name: 'Search' }).click();
  await expect(page.getByText('Gratitude morning')).toBeVisible();

  // Related memories stays in memory and is dismissible.
  await page.getByRole('button', { name: 'Clear all filters' }).click();
  await expect(page.getByText('Another gratitude note')).toBeVisible();
  await page.getByRole('button', { name: /^Actions for/ }).first().click();
  await page.getByRole('menuitem', { name: 'Related memories' }).click();
  await expect(page.getByTestId('related-memories')).toBeVisible();
  await page.getByTestId('related-memories').getByRole('button', { name: 'Dismiss' }).click();

  expect(external).toEqual([]);
});
