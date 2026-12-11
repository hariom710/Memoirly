import { expect, test } from '@playwright/test';

const password = 'a-long-e2e-password-123';

async function registerAndLogin(page: import('@playwright/test').Page) {
  const username = `e2e${Date.now()}`;
  await page.goto('/register');
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByLabel('Confirm password').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('Save your recovery key')).toBeVisible();
  const recoveryKey = (await page.locator('pre').innerText()).trim();
  await page.getByLabel('Type the key again to confirm you saved it').fill((await page.getByTestId('recovery-key').innerText()).trim());
  await page.getByRole('button', { name: /I saved it/ }).click();

  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Unlock your memories' }).click();
  await page.getByRole('link', { name: 'Dashboard' }).click();
  await expect(page.getByTestId('dashboard-screen')).toBeVisible();
  await page.getByRole('link', { name: 'Diary' }).click();
  await expect(page.getByLabel('Diary entry')).toBeVisible();
  return { username, recoveryKey };
}

test('register, write, logout, login, decrypt, change password, login again', async ({ page }) => {
  const { username } = await registerAndLogin(page);

  const saved = page.waitForResponse(
    (response) =>
      response.url().includes('/api/entries/') &&
      response.request().method() === 'PUT' &&
      response.ok(),
  );
  await page.getByLabel('Diary entry').fill('A private memoir line');
  await saved;
  await expect(page.getByText('Lavender = written · outline = empty')).toBeVisible();
  await page.getByRole('button', { name: 'Log out' }).click();

  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Unlock your memories' }).click();
  await page.getByRole('link', { name: 'Diary', exact: true }).click();
  await expect(page.getByLabel('Diary entry')).toHaveValue('A private memoir line');

  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByLabel('Current password').fill(password);
  await page.getByLabel('New password', { exact: true }).fill('a-new-e2e-password-456');
  await page.getByLabel('Confirm new password').fill('a-new-e2e-password-456');
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByText(/Password changed/)).toBeVisible();

  await page.getByRole('button', { name: 'Log out' }).click();
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password', { exact: true }).fill('a-new-e2e-password-456');
  await page.getByRole('button', { name: 'Unlock your memories' }).click();
  await page.getByRole('link', { name: 'Diary', exact: true }).click();
  await expect(page.getByLabel('Diary entry')).toHaveValue('A private memoir line');
});

test('recovery-key login decrypts an existing entry', async ({ page }) => {
  const { username, recoveryKey } = await registerAndLogin(page);
  const saved = page.waitForResponse(
    (r) => r.url().includes('/api/entries/') && r.request().method() === 'PUT' && r.ok(),
  );
  await page.getByLabel('Diary entry').fill('recovered by key');
  await saved;
  await page.getByRole('button', { name: 'Log out' }).click();

  await page.goto('/recovery');
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Recovery key').fill(recoveryKey);
  await page.getByRole('button', { name: 'Verify recovery key' }).click();
  const nextPassword = 'a-new-recovery-password-123';
  await page.getByLabel('New password', { exact: true }).fill(nextPassword);
  await page.getByLabel('Confirm new password').fill(nextPassword);
  await page.getByRole('button', { name: 'Set new password' }).click();
  await page.getByRole('link', { name: 'Diary', exact: true }).click();
  await expect(page.getByLabel('Diary entry')).toHaveValue('recovered by key');
});

test('surfaces a version conflict warning', async ({ page }) => {
  await registerAndLogin(page);
  await page.route('**/api/entries/**', async (route) => {
    if (route.request().method() === 'PUT') {
      await route.fulfill({
        status: 409,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Entry changed since it was loaded' }),
      });
    } else {
      await route.continue();
    }
  });
  await page.getByLabel('Diary entry').fill('Conflict test');
  await expect(page.getByText(/Conflict detected/)).toBeVisible({ timeout: 10_000 });
});

test('offline outbox stores ciphertext only and syncs on reconnect', async ({ page, context }) => {
  await registerAndLogin(page);
  await page.getByLabel('Diary entry').fill('online text');
  await page.waitForTimeout(1200);

  await context.setOffline(true);
  await page.getByLabel('Diary entry').fill('secret offline thought');
  await expect(page.getByText(/Saved offline/)).toBeVisible({ timeout: 10_000 });

  const storage = await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open('memoirly', 2);
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const outbox = await new Promise<Array<Record<string, unknown>>>((resolve, reject) => {
      const request = database.transaction('outbox-v2', 'readonly').objectStore('outbox-v2').getAll();
      request.onsuccess = () => resolve(request.result as Array<Record<string, unknown>>);
      request.onerror = () => reject(request.error);
    });
    return {
      outbox,
      localStorage: { ...localStorage },
      sessionStorage: { ...sessionStorage },
      cookies: document.cookie,
    };
  });
  expect(storage.outbox.length).toBeGreaterThan(0);
  expect(JSON.stringify(storage.outbox)).not.toContain('secret offline thought');
  expect(JSON.stringify(storage.localStorage)).not.toContain('secret offline thought');
  expect(JSON.stringify(storage.sessionStorage)).not.toContain('secret offline thought');
  expect(storage.cookies).not.toContain('CryptoKey');

  await context.setOffline(false);
  await expect.poll(async () => {
    return page.evaluate(async () => {
      const database = await new Promise<IDBDatabase>((resolve) => {
        const open = indexedDB.open('memoirly', 2);
        open.onsuccess = () => resolve(open.result);
      });
      return new Promise<number>((resolve) => {
        const request = database.transaction('outbox-v2', 'readonly').objectStore('outbox-v2').count();
        request.onsuccess = () => resolve(request.result);
      });
    });
  }).toBe(0);

  const synced = await page.evaluate(async () => {
    const response = await fetch(`/api/entries/${new Date().toISOString().slice(0, 10)}`);
    return response.json() as Promise<{ version: number; contentCt: string }>;
  });
  expect(synced.version).toBeGreaterThan(1);
  expect(synced.contentCt).not.toContain('secret offline thought');
});
