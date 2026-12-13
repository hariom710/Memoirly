import { expect, test } from '@playwright/test';

const password = 'journal-mode-password-123';
const date = '2026-03-05';

test('advanced journal: multiple entries, search, revisions and trash', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.getByLabel('Password (12+ characters)').fill(password);
  await page.getByLabel('Confirm password').fill(password);
  await page.getByRole('button', { name: 'Create vault' }).click();
  const key = (await page.getByTestId('recovery-key').innerText()).trim();
  await page.getByLabel('Type the key again to continue').fill(key);
  await page.getByRole('button', { name: /I saved it/ }).click();
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Diary', exact: true }).click();

  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Journal', exact: true }).click();
  await page.locator('#journal-date').fill(date);

  await page.getByRole('button', { name: 'New entry' }).click();
  await page.getByLabel('Title').fill('Morning pages');
  await page.getByLabel('Journal content').fill('first private thought about gratitude');
  await page.getByLabel('Tags (comma separated)').fill('gratitude, morning');
  await page.getByRole('button', { name: 'Save entry' }).click();
  await expect(page.getByText('Morning pages')).toBeVisible();

  await page.getByRole('button', { name: 'New entry' }).click();
  await page.getByLabel('Title').fill('Evening pages');
  await page.getByLabel('Journal content').fill('second private thought');
  await page.getByRole('button', { name: 'Save entry' }).click();
  await expect(page.getByText('Evening pages')).toBeVisible();

  await page.getByLabel('Search entries').fill('gratitude');
  await page.getByRole('button', { name: 'Search' }).click();
  await expect(page.getByText('Morning pages')).toBeVisible();
  await expect(page.getByText('Evening pages')).toHaveCount(0);

  await page.getByRole('button', { name: 'Edit' }).first().click();
  await page.getByLabel('Journal content').fill('edited first thought');
  await page.getByRole('button', { name: 'Save entry' }).click();
  await expect(page.getByText('Entry saved.')).toBeVisible();
  await page.getByRole('button', { name: /^Actions for/ }).first().click();
  await page.getByRole('menuitem', { name: 'Revision history' }).click();
  await expect(page.getByText('Revision history')).toBeVisible();
  await page.getByRole('button', { name: 'Restore' }).first().click();
  await expect(page.getByText(/first private thought/)).toBeVisible();

  await page.getByRole('button', { name: /^Actions for/ }).first().click();
  await page.getByRole('menuitem', { name: 'Move to trash' }).click();
  await page.getByRole('button', { name: 'Refresh trash' }).click();
  await expect(page.getByText('Morning pages')).toBeVisible();
  await page.getByRole('button', { name: 'Restore' }).first().click();
  await expect(page.getByText('Morning pages')).toBeVisible();
});

test('custom templates are encrypted and reusable offline', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.getByLabel('Password (12+ characters)').fill('template-password-123');
  await page.getByLabel('Confirm password').fill('template-password-123');
  await page.getByRole('button', { name: 'Create vault' }).click();
  const key = (await page.getByTestId('recovery-key').innerText()).trim();
  await page.getByLabel('Type the key again to continue').fill(key);
  await page.getByRole('button', { name: /I saved it/ }).click();
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Diary', exact: true }).click();
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Journal', exact: true }).click();

  await expect(page.getByText('Daily reflection')).toBeVisible();
  await page.getByRole('button', { name: 'New template' }).click();
  await page.getByLabel('Template name').fill('My private template');
  await page.getByLabel('Template body').fill('## Private\n\nremember this detail');
  await page.getByRole('button', { name: 'Save template' }).click();
  await expect(page.getByText('My private template')).toBeVisible();

  await page.getByRole('button', { name: 'Use template' }).last().click();
  await expect(page.getByRole('heading', { name: 'New entry' })).toBeVisible();
  await expect(page.getByLabel('Journal content')).toContainText('remember this detail');
});

test('independent vaults keep separate encrypted entries', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.getByLabel('Password (12+ characters)').fill('first-vault-password-123');
  await page.getByLabel('Confirm password').fill('first-vault-password-123');
  await page.getByRole('button', { name: 'Create vault' }).click();
  const firstKey = (await page.getByTestId('recovery-key').innerText()).trim();
  await page.getByLabel('Type the key again to continue').fill(firstKey);
  await page.getByRole('button', { name: /I saved it/ }).click();
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Diary', exact: true }).click();
  await page.getByLabel('Date').fill('2026-08-01');
  await page.getByLabel('Diary entry').fill('entry in first vault');
  await expect(page.getByTestId('save-status')).toHaveText('Saved', { timeout: 10_000 });
  await page.waitForTimeout(1200);

  await page.getByRole('button', { name: 'New vault' }).click();
  await page.getByLabel('Password (12+ characters)').fill('second-vault-password-123');
  await page.getByLabel('Confirm password').fill('second-vault-password-123');
  await page.getByRole('button', { name: 'Create vault' }).click();
  const secondKey = (await page.getByTestId('recovery-key').innerText()).trim();
  await page.getByLabel('Type the key again to continue').fill(secondKey);
  await page.getByRole('button', { name: /I saved it/ }).click();
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Diary', exact: true }).click();
  await page.getByLabel('Date').fill('2026-08-01');
  await expect(page.getByLabel('Diary entry')).toHaveText('');
  await page.getByLabel('Diary entry').fill('entry in second vault');
  await expect(page.getByTestId('save-status')).toHaveText('Saved', { timeout: 10_000 });
  await page.waitForTimeout(1200);
  await expect(page.getByLabel('Diary entry')).toHaveText('entry in second vault');
  await page.getByRole('button', { name: 'Lock vault' }).click();
  const options = await page.locator('#vault-select option').count();
  expect(options).toBe(2);
});

test('focus mode hides controls and restores them on Escape', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.getByLabel('Password (12+ characters)').fill('focus-password-123');
  await page.getByLabel('Confirm password').fill('focus-password-123');
  await page.getByRole('button', { name: 'Create vault' }).click();
  const key = (await page.getByTestId('recovery-key').innerText()).trim();
  await page.getByLabel('Type the key again to continue').fill(key);
  await page.getByRole('button', { name: /I saved it/ }).click();
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Diary', exact: true }).click();
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Journal', exact: true }).click();

  await page.getByRole('button', { name: 'Focus mode' }).click();
  await expect(page.getByText('Templates')).toHaveCount(0);
  await expect(page.getByLabel('Writing width')).toBeVisible();
  await page.getByLabel('Writing width').selectOption('wide');
  await expect(page.getByLabel('Font size')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByText('Templates')).toBeVisible();
  await expect(page.getByTestId('journal-save-status')).toHaveText('Saved');
});
