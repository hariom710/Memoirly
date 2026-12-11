import { expect, test, type Page } from '@playwright/test';

const password = 'tracker-server-password-123';

async function registerAndLogin(page: Page) {
  const username = `tracker${Date.now()}`;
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

test('server trackers: real encrypted CRUD, ciphertext transport, persistence, Annual Wrapped', async ({ page }) => {
  test.setTimeout(120_000);
  const username = await registerAndLogin(page);
  const posts: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/trackers') && request.method() !== 'GET') posts.push(request.postData() ?? '');
  });

  await page.getByRole('link', { name: 'Trackers' }).click();
  await expect(page.getByTestId('tracker-hub')).toBeVisible();
  await page.getByLabel('Mood', { exact: true }).fill('server-calm');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByTestId('tracker-row')).toContainText('server-calm');
  expect(posts.join('\n')).not.toContain('server-calm');
  expect(posts.join('\n')).toContain('recordCt');
  await page.screenshot({ path: 'test-results/server-trackers-desktop.png', fullPage: true });

  // reload + login -> persisted via server encrypted records
  await page.reload();
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Unlock your memories' }).click();
  await page.getByRole('link', { name: 'Dashboard' }).click();
  await expect(page.getByTestId('dashboard-screen')).toBeVisible();
  await page.getByRole('link', { name: 'Diary' }).click();
  await expect(page.getByLabel('Diary entry')).toBeVisible();
  await page.getByRole('link', { name: 'Trackers' }).click();
  await expect(page.getByTestId('tracker-row')).toContainText('server-calm');

  // Annual Wrapped loads real server tracker data
  await page.getByRole('link', { name: 'Journal' }).click();
  await page.getByRole('button', { name: /Show Annual Wrapped/ }).click();
  await expect(page.getByTestId('annual-wrapped-privacy')).toBeVisible();
  await expect(page.getByText('Mood Trends (recorded)')).toBeVisible();
  await expect(page.getByText('server-calm')).toBeVisible();
});

test('server trackers: all 11 reachable + mobile viewport', async ({ page }) => {
  test.setTimeout(120_000);
  await registerAndLogin(page);
  await page.getByRole('link', { name: 'Trackers' }).click();
  const labels = ['Mood', 'Habit', 'Food', 'Sleep', 'Goal', 'Gratitude', 'Dream', 'Expense', 'Daily Tasks', 'Life Timeline', 'Achievements'];
  for (const label of labels) {
    await page.getByRole('button', { name: label, exact: true }).click();
    await expect(page.getByRole('heading', { name: label, exact: true })).toBeVisible();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Mood', exact: true }).click();
  await expect(page.getByTestId('tracker-hub')).toBeVisible();
  await page.screenshot({ path: 'test-results/server-trackers-mobile.png', fullPage: true });
});
