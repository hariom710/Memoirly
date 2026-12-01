import { randomUUID } from 'node:crypto';
import { decryptString, encryptString, unlockVault } from '@memoirly/crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { loginUser, makeClient, registerUser } from './helpers.js';

interface JournalEntryWire {
  id: string;
  date: string;
  kind: 'entry' | 'draft';
  recordCt: string;
  formatVersion: number;
  version: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

const password = 'journal-api-password-123';
const date = '2026-04-12';

async function encrypted(keys: Awaited<ReturnType<typeof unlockVault>>, value: unknown): Promise<string> {
  return encryptString(keys.content, JSON.stringify(value));
}

describe('v2 journal API', () => {
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeAll(async () => {
    // This suite registers many users; production rate limits stay untouched.
    app = await buildApp({ ...loadConfig(), rateLimitEnabled: false });
    await app.ready();
  });

  async function signedIn() {
    const client = makeClient(app);
    const { username, vault } = await registerUser(client, password);
    expect((await loginUser(client, username, password)).status).toBe(200);
    return { client, username, keys: await unlockVault(password, vault.envelope) };
  }

  it('stores only ciphertext and allows several entries on one day', async () => {
    const { client, keys } = await signedIn();
    const first = randomUUID();
    const second = randomUUID();
    const secret = { title: 'Private title', content: 'a secret thought', tags: ['gratitude'], favourite: true };
    const created = await client.request<JournalEntryWire>('POST', '/api/journal/entries', {
      id: first,
      date,
      kind: 'entry',
      recordCt: await encrypted(keys, secret),
      formatVersion: 2,
    });
    expect(created.status).toBe(200);
    expect(JSON.stringify(created.body)).not.toContain('Private title');
    expect(JSON.stringify(created.body)).not.toContain('a secret thought');
    expect(created.body.version).toBe(1);

    await client.request('POST', '/api/journal/entries', {
      id: second,
      date,
      kind: 'entry',
      recordCt: await encrypted(keys, { title: 'Second', content: 'another thought' }),
      formatVersion: 2,
    });
    const list = await client.request<{ entries: JournalEntryWire[] }>('GET', `/api/journal/entries?from=${date}&to=${date}`);
    expect(list.body.entries.map((entry) => entry.id).sort()).toEqual([first, second].sort());
    const one = await client.request<JournalEntryWire>('GET', `/api/journal/entries/${first}`);
    expect(JSON.parse(await decryptString(keys.content, one.body.recordCt))).toMatchObject(secret);
  });

  it('rejects writes without CSRF and an unauthenticated read', async () => {
    const { client, keys } = await signedIn();
    const anon = makeClient(app);
    await anon.init();
    expect((await anon.request('GET', '/api/journal/entries')).status).toBe(401);

    const raw = await client.jar.get('csrf');
    const response = await app.inject({
      method: 'POST',
      url: '/api/journal/entries',
      headers: { cookie: `csrf=${raw ?? ''}; memoirly_session=invalid` },
      payload: {
        id: randomUUID(),
        date,
        kind: 'entry',
        recordCt: await encrypted(keys, { content: 'x' }),
        formatVersion: 2,
      },
    });
    expect([401, 403]).toContain(response.statusCode);
  });

  it('enforces ownership on every record operation', async () => {
    const owner = await signedIn();
    const id = randomUUID();
    await owner.client.request('POST', '/api/journal/entries', {
      id,
      date,
      kind: 'entry',
      recordCt: await encrypted(owner.keys, { content: 'mine' }),
      formatVersion: 2,
    });
    const other = await signedIn();
    expect((await other.client.request('GET', `/api/journal/entries/${id}`)).status).toBe(404);
    expect((await other.client.request('PUT', `/api/journal/entries/${id}`, {
      recordCt: await encrypted(other.keys, { content: 'stolen' }),
      formatVersion: 2,
    }, { 'if-match': '1' })).status).toBe(404);
    expect((await other.client.request('POST', `/api/journal/entries/${id}/trash`, undefined, { 'if-match': '1' })).status).toBe(404);
    expect((await other.client.request('DELETE', `/api/journal/entries/${id}`)).status).toBe(404);
  });

  it('requires If-Match and refuses stale writes', async () => {
    const { client, keys } = await signedIn();
    const id = randomUUID();
    await client.request('POST', '/api/journal/entries', {
      id, date, kind: 'entry', recordCt: await encrypted(keys, { content: 'v1' }), formatVersion: 2,
    });
    const noHeader = await client.request('PUT', `/api/journal/entries/${id}`, {
      recordCt: await encrypted(keys, { content: 'no header' }), formatVersion: 2,
    });
    expect(noHeader.status).toBe(400);
    const stale = await client.request('PUT', `/api/journal/entries/${id}`, {
      recordCt: await encrypted(keys, { content: 'stale' }), formatVersion: 2,
    }, { 'if-match': '99' });
    expect(stale.status).toBe(409);
    const fresh = await client.request<JournalEntryWire>('PUT', `/api/journal/entries/${id}`, {
      recordCt: await encrypted(keys, { content: 'current' }), formatVersion: 2,
    }, { 'if-match': '1' });
    expect(fresh.status).toBe(200);
    expect(fresh.body.version).toBe(2);
    expect(JSON.parse(await decryptString(keys.content, fresh.body.recordCt))).toEqual({ content: 'current' });
  });

  it('trashes, restores and permanently deletes an entry', async () => {
    const { client, keys } = await signedIn();
    const id = randomUUID();
    await client.request('POST', '/api/journal/entries', {
      id, date, kind: 'entry', recordCt: await encrypted(keys, { content: 'temporary' }), formatVersion: 2,
    });
    expect((await client.request<{ entries: JournalEntryWire[] }>('GET', `/api/journal/entries?from=${date}&to=${date}`)).body.entries).toHaveLength(1);
    expect((await client.request('POST', `/api/journal/entries/${id}/trash`, undefined, { 'if-match': '1' })).status).toBe(200);
    expect((await client.request<{ entries: JournalEntryWire[] }>('GET', `/api/journal/entries?from=${date}&to=${date}`)).body.entries).toHaveLength(0);
    const trashed = await client.request<{ entries: JournalEntryWire[] }>('GET', `/api/journal/entries?from=${date}&to=${date}&includeTrash=true`);
    expect(trashed.body.entries[0]?.deletedAt).toBeTruthy();
    expect((await client.request('POST', `/api/journal/entries/${id}/restore`, undefined, { 'if-match': '2' })).status).toBe(200);
    expect((await client.request<{ entries: JournalEntryWire[] }>('GET', `/api/journal/entries?from=${date}&to=${date}`)).body.entries).toHaveLength(1);
    expect((await client.request('DELETE', `/api/journal/entries/${id}`)).status).toBe(204);
    expect((await client.request('GET', `/api/journal/entries/${id}`)).status).toBe(404);
  });

  it('keeps drafts and revisions ciphertext-only and ownership-scoped', async () => {
    const { client, keys } = await signedIn();
    const id = randomUUID();
    await client.request('POST', '/api/journal/entries', {
      id, date, kind: 'draft', recordCt: await encrypted(keys, { content: 'unfinished' }), formatVersion: 2,
    });
    expect((await client.request<{ entries: JournalEntryWire[] }>('GET', `/api/journal/entries?from=${date}&to=${date}`)).body.entries).toHaveLength(0);
    const drafts = await client.request<{ entries: JournalEntryWire[] }>('GET', `/api/journal/entries?from=${date}&to=${date}&includeDrafts=true`);
    expect(drafts.body.entries).toHaveLength(1);

    const revisionId = randomUUID();
    const previous = await encrypted(keys, { content: 'older version' });
    expect((await client.request('POST', `/api/journal/entries/${id}/revisions`, {
      id: revisionId, entryId: id, recordCt: previous, formatVersion: 2,
    })).status).toBe(200);
    const list = await client.request<{ revisions: Array<{ recordCt: string; entryId: string }> }>('GET', `/api/journal/entries/${id}/revisions`);
    expect(list.body.revisions).toHaveLength(1);
    expect(JSON.parse(await decryptString(keys.content, list.body.revisions[0]!.recordCt))).toEqual({ content: 'older version' });
    expect((await client.request('POST', `/api/journal/entries/${id}/revisions`, {
      id: randomUUID(), entryId: randomUUID(), recordCt: previous, formatVersion: 2,
    })).status).toBe(400);
  });

  it('stores custom templates as ciphertext with ownership checks', async () => {
    const { client, keys } = await signedIn();
    const id = randomUUID();
    const nameCt = await encryptString(keys.content, 'Private template');
    const bodyCt = await encryptString(keys.content, 'a personal prompt');
    const created = await client.request<{ id: string; nameCt: string }>('POST', '/api/journal/templates', {
      id, nameCt, bodyCt, formatVersion: 2,
    });
    expect(created.status).toBe(200);
    expect(created.body.nameCt).toBe(nameCt);
    const list = await client.request<{ templates: Array<{ nameCt: string; bodyCt: string; updatedAt: string }> }>('GET', '/api/journal/templates');
    expect(list.body.templates).toHaveLength(1);
    expect(await decryptString(keys.content, list.body.templates[0]!.nameCt)).toBe('Private template');

    const other = await signedIn();
    expect((await other.client.request('PUT', `/api/journal/templates/${id}`, {
      id, nameCt, bodyCt, formatVersion: 2,
    }, { 'if-match': '1' })).status).toBe(404);
    expect((await other.client.request('DELETE', `/api/journal/templates/${id}`)).status).toBe(404);
    expect((await client.request('DELETE', `/api/journal/templates/${id}`)).status).toBe(204);
  });

  it('encrypted account export includes v2 records and templates', async () => {
    const { client, keys } = await signedIn();
    await client.request('POST', '/api/journal/entries', {
      id: randomUUID(), date, kind: 'entry',
      recordCt: await encrypted(keys, { title: 'Exported title', content: 'exported secret' }),
      formatVersion: 2,
    });
    await client.request('POST', '/api/journal/templates', {
      id: randomUUID(),
      nameCt: await encryptString(keys.content, 'Exported template'),
      bodyCt: await encryptString(keys.content, 'template secret'),
      formatVersion: 2,
    });
    const exported = await client.request<{ journalEntries: unknown[]; journalTemplates: unknown[] }>('GET', '/api/account/export');
    expect(exported.body.journalEntries).toHaveLength(1);
    expect(exported.body.journalTemplates).toHaveLength(1);
    const dump = JSON.stringify(exported.body);
    expect(dump).not.toContain('exported secret');
    expect(dump).not.toContain('Exported title');
    expect(dump).not.toContain('template secret');
  });

  it('coexists with legacy one-per-day diary records', async () => {
    const { client, keys } = await signedIn();
    const legacyDate = '2026-04-13';
    const legacy = await encryptString(keys.content, 'legacy body');
    expect((await client.request('PUT', `/api/entries/${legacyDate}`, { contentCt: legacy, foodCt: null, formatVersion: 1 })).status).toBe(200);
    expect((await client.request<{ contentCt: string }>('GET', `/api/entries/${legacyDate}`)).body.contentCt).toBe(legacy);
    expect((await client.request<{ dates: string[] }>('GET', '/api/entries')).body.dates).toContain(legacyDate);
  });
});
