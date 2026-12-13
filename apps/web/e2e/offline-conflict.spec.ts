import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
// Tiptap renders paragraphs as block elements; textContent concatenates them
// without separators. Compare normalized text so assertions stay about content.
async function expectEditorText(locator: import('@playwright/test').Locator, expected: string) {
  const normalized = expected.replace(/\s+/g, ' ').trim();
  await expect.poll(async () => (await locator.innerText()).replace(/\s+/g, ' ').trim(), { timeout: 20_000 }).toBe(normalized);
}


const password = 'conflict-e2e-password-123!';

async function login(page: Page, username: string) {
  await page.context().setOffline(false);
  await page.goto('/login');
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Unlock your memories' }).click();
  await page.getByRole('link', { name: 'Dashboard' }).click();
  await expect(page.getByTestId('dashboard-screen')).toBeVisible();
  await page.getByRole('link', { name: 'Diary' }).click();
  await expect(page.getByLabel('Diary entry')).toBeVisible();
}

async function registerAndLogin(page: Page) {
  await page.context().setOffline(false);
  const username = `cf${Date.now()}${Math.floor(Math.random() * 1000)}`;
  await page.goto('/register');
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByLabel('Confirm password').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('Save your recovery key')).toBeVisible();
  await page.getByLabel('Type the key again to confirm you saved it').fill((await page.getByTestId('recovery-key').innerText()).trim());
  await page.getByRole('button', { name: /I saved it/ }).click();
  await login(page, username);
  return username;
}

async function settledValue(page: Page, expected: string) {
  let value = '';
  for (let i = 0; i < 30; i++) {
    value = (await page.getByLabel('Diary entry').textContent()) ?? '';
    if (value === expected) break;
    await page.waitForTimeout(300);
  }
  return value;
}

async function outboxRows(page: Page): Promise<Array<Record<string, unknown>>> {
  return page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open('memoirly', 2);
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    return new Promise<Array<Record<string, unknown>>>((resolve, reject) => {
      const request = database.transaction('outbox-v2', 'readonly').objectStore('outbox-v2').getAll();
      request.onsuccess = () => resolve(request.result as Array<Record<string, unknown>>);
      request.onerror = () => reject(request.error);
    });
  });
}

interface Setup {
  ctxA: BrowserContext;
  ctxB: BrowserContext;
  pageA: Page;
  pageB: Page;
  username: string;
  base: string;
  mine: string;
  server: string;
  date: string;
}

/** Two real browser profiles on one real API: B edits offline, A edits online. */
async function setupConflict(browser: Browser, reconnect = true): Promise<Setup> {
  const ctxA = await browser.newContext();
  const ctxB = await browser.newContext();
  const pageA = await ctxA.newPage();
  const pageB = await ctxB.newPage();
  const username = await registerAndLogin(pageA);
  const date = new Date().toISOString().slice(0, 10);

  // A creates the entry (version 1).
  const putBase = pageA.waitForResponse(
    (r) => r.url().includes('/api/entries/') && r.request().method() === 'PUT' && r.ok(),
    { timeout: 30000 },
  );
  const base = `base line ${Date.now()}`;
  await pageA.getByLabel('Diary entry').fill(base);
  await putBase;
  await pageA.waitForTimeout(1200);

  // B sees the base entry.
  await login(pageB, username);
  await expect.poll(() => settledValue(pageB, base)).toBe(base);

  // B goes offline and edits — the write is queued locally.
  await ctxB.setOffline(true);
  const mine = `${base}\nB offline edit ${Date.now()}`;
  await pageB.getByLabel('Diary entry').fill(mine);
  await expect(pageB.getByText(/Saved offline/)).toBeVisible({ timeout: 20000 });

  // A edits the same day while B is offline (version 2).
  const putA = pageA.waitForResponse(
    (r) => r.url().includes('/api/entries/') && r.request().method() === 'PUT' && r.ok(),
    { timeout: 30000 },
  );
  const server = `${base}\nA online edit ${Date.now()}`;
  await pageA.getByLabel('Diary entry').fill(server);
  await putA;
  await pageA.waitForTimeout(1200);

  if (reconnect) {
    await ctxB.setOffline(false);
    await expect(pageB.getByText(/Conflict detected/)).toBeVisible({ timeout: 25000 });
  }
  return { ctxA, ctxB, pageA, pageB, username, base, mine, server, date };
}

async function cleanup(setup: Setup) {
  await setup.ctxA.close();
  await setup.ctxB.close();
}

test('reconnect keeps B\'s draft, shows both versions, and leaves the server intact', async ({ browser }) => {
  test.setTimeout(120_000);
  const s = await setupConflict(browser);
  try {
    await expectEditorText(s.pageB.getByLabel('Diary entry'), s.mine);
    await expect(s.pageB.getByTestId('conflict-mine')).toContainText('B offline edit');
    await expect(s.pageB.getByTestId('conflict-server')).toContainText('A online edit');
    expect(await outboxRows(s.pageB)).toHaveLength(1);
    const entry = await s.pageA.evaluate(
      async (d) => (await fetch(`/api/entries/${d}`)).json() as Promise<{ version: number }>,
      s.date,
    );
    expect(entry.version).toBe(2);
  } finally {
    await cleanup(s);
  }
});

test('Keep mine rebases onto the server version and clears the outbox', async ({ browser }) => {
  test.setTimeout(120_000);
  const s = await setupConflict(browser);
  try {
    await s.pageB.getByRole('button', { name: 'Keep mine' }).click();
    await expect(s.pageB.getByRole('alertdialog')).toHaveCount(0);
    await expectEditorText(s.pageB.getByLabel('Diary entry'), s.mine);
    await expect.poll(async () => (await outboxRows(s.pageB)).length).toBe(0);
    // A fresh login reads the resolved entry back from the server.
    await s.pageB.reload();
    await login(s.pageB, s.username);
    await expectEditorText(s.pageB.getByLabel('Diary entry'), s.mine);
  } finally {
    await cleanup(s);
  }
});

test('Use server version adopts the saved entry and clears the outbox', async ({ browser }) => {
  test.setTimeout(120_000);
  const s = await setupConflict(browser);
  try {
    await s.pageB.getByRole('button', { name: 'Use server version' }).click();
    await expect(s.pageB.getByRole('alertdialog')).toHaveCount(0);
    await expectEditorText(s.pageB.getByLabel('Diary entry'), s.server);
    await expect.poll(async () => (await outboxRows(s.pageB)).length).toBe(0);
    await s.pageB.reload();
    await login(s.pageB, s.username);
    await expectEditorText(s.pageB.getByLabel('Diary entry'), s.server);
  } finally {
    await cleanup(s);
  }
});

test('Keep both appends the server text below mine with a divider', async ({ browser }) => {
  test.setTimeout(120_000);
  const s = await setupConflict(browser);
  try {
    await s.pageB.getByRole('button', { name: 'Keep both' }).click();
    await expect(s.pageB.getByRole('alertdialog')).toHaveCount(0);
    await expectEditorText(s.pageB.getByLabel('Diary entry'), `${s.mine} ${s.server}`);
    await expect(s.pageB.getByLabel('Diary entry').locator('hr')).toHaveCount(1);
    await expect.poll(async () => (await outboxRows(s.pageB)).length).toBe(0);
    await s.pageB.reload();
    await login(s.pageB, s.username);
    await expectEditorText(s.pageB.getByLabel('Diary entry'), `${s.mine} ${s.server}`);
    await expect(s.pageB.getByLabel('Diary entry').locator('hr')).toHaveCount(1);
  } finally {
    await cleanup(s);
  }
});

test('a conflict survives a reload because the state is in IndexedDB', async ({ browser }) => {
  test.setTimeout(120_000);
  const s = await setupConflict(browser);
  try {
    await s.pageB.reload();
    await login(s.pageB, s.username);
    await expect(s.pageB.getByText(/Conflict detected/)).toBeVisible({ timeout: 25000 });
    await expectEditorText(s.pageB.getByLabel('Diary entry'), s.mine);
    const rows = await outboxRows(s.pageB);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.status).toBe('conflicted');
  } finally {
    await cleanup(s);
  }
});

test('pending rows stay encrypted while locked and retry after login', async ({ browser }) => {
  test.setTimeout(120_000);
  const s = await setupConflict(browser, false);
  try {
    await s.pageB.getByRole('button', { name: 'Lock vault' }).click();
    await expect(s.pageB.getByLabel('Username')).toBeVisible();
    const rows = await outboxRows(s.pageB);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.status).toBeUndefined();
    expect(JSON.stringify(rows)).not.toContain('B offline edit');

    await s.ctxB.setOffline(false);
    await login(s.pageB, s.username);
    await expect(s.pageB.getByText(/Conflict detected/)).toBeVisible({ timeout: 25000 });
    await expectEditorText(s.pageB.getByLabel('Diary entry'), s.mine);
  } finally {
    await cleanup(s);
  }
});
