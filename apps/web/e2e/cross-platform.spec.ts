import { expect, test } from '@playwright/test';
import {
  decryptStringWith,
  encryptStringWith,
  unlockVaultWith,
  type VaultEnvelope,
} from '@memoirly/crypto';
import { createNodeProvider } from '@memoirly/crypto/node-provider';

const password = 'a-cross-platform-password-123';
const provider = createNodeProvider();

async function login(page: import('@playwright/test').Page, username: string) {
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Unlock your memories' }).click();
  await page.getByRole('link', { name: 'Dashboard' }).click();
  await expect(page.getByTestId('dashboard-screen')).toBeVisible();
  await page.getByRole('link', { name: 'Diary' }).click();
  await expect(page.getByLabel('Diary entry')).toBeVisible();
}

async function registerAndLogin(page: import('@playwright/test').Page, username: string) {
  await page.goto('/register');
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByLabel('Confirm password').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByLabel('Type the key again to confirm you saved it').fill((await page.getByTestId('recovery-key').innerText()).trim());
  await page.getByRole('button', { name: /I saved it/ }).click();
  await login(page, username);
}

test('a web entry decrypts with the shared Node reference provider', async ({ page }) => {
  const username = `cross${Date.now()}`;
  await registerAndLogin(page, username);
  const text = 'written in the web app, decrypted by the shared provider';
  const saved = page.waitForResponse(
    (r) => r.url().includes('/api/entries/') && r.request().method() === 'PUT' && r.ok(),
  );
  await page.getByLabel('Diary entry').fill(text);
  await saved;

  const date = new Date().toISOString().slice(0, 10);
  const entry = await page.evaluate(async (d) =>
    (await fetch(`/api/entries/${d}`)).json() as Promise<{ contentCt: string }>, date);
  const vault = await page.evaluate(async () =>
    (await fetch('/api/account/vault')).json() as Promise<{ envelope: VaultEnvelope }>);
  const keys = await unlockVaultWith(provider, password, vault.envelope);
  expect(await decryptStringWith(provider, keys.content, entry.contentCt)).toBe(text);
});

test('an entry encrypted by the shared provider decrypts in the web app', async ({ page }) => {
  const username = `cross${Date.now()}`;
  await registerAndLogin(page, username);
  const date = new Date().toISOString().slice(0, 10);
  const text = 'encrypted by the shared provider, decrypted in the web app';

  const vault = await page.evaluate(async () =>
    (await fetch('/api/account/vault')).json() as Promise<{ envelope: VaultEnvelope }>);
  const keys = await unlockVaultWith(provider, password, vault.envelope);
  const contentCt = await encryptStringWith(provider, keys.content, text);

  await page.evaluate(
    async ({ d, ct }) => {
      const csrf = await (await fetch('/api/csrf')).json() as { token: string };
      await fetch(`/api/entries/${d}`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json', 'x-csrf-token': csrf.token },
        body: JSON.stringify({ contentCt: ct, foodCt: null, formatVersion: 1 }),
      });
    },
    { d: date, ct: contentCt },
  );

  await page.goto('/login');
  await login(page, username);
  await expect(page.getByLabel('Diary entry')).toHaveValue(text);
});
