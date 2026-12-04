import { randomUUID } from 'node:crypto';
import { encryptString, unlockVault } from '@memoirly/crypto';
import { capsuleOpenedEntryId } from '@memoirly/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { loginUser, makeClient, registerUser } from './helpers.js';

const PASSWORD = 'capsule-api-password-123';
const DATE = '2026-06-01';

describe('server Time Capsule API', () => {
  let app: Awaited<ReturnType<typeof buildApp>>;
  beforeAll(async () => { app = await buildApp({ ...loadConfig(), rateLimitEnabled: false }); await app.ready(); });

  async function user() {
    const client = makeClient(app);
    const { username, vault } = await registerUser(client, PASSWORD);
    await loginUser(client, username, PASSWORD);
    return { client, keys: await unlockVault(PASSWORD, vault.envelope) };
  }
  const ct = async (keys: Awaited<ReturnType<typeof user>>['keys'], v: unknown) => encryptString(keys.content, JSON.stringify(v));

  it('create/list/edit with ciphertext-only + version conflict', async () => {
    const { client, keys } = await user();
    const id = randomUUID();
    const secret = 'letter-secret';
    const created = await client.request<{ version: number }>('POST', '/api/capsules', { id, date: DATE, kind: 'timecapsule', recordCt: await ct(keys, { title: 'A', content: secret, openingDate: '2999-01-01' }), formatVersion: 2 });
    expect(created.status).toBe(200);
    const list = await client.request<{ records: Array<{ id: string; recordCt: string }>; openedIds: string[] }>('GET', '/api/capsules');
    expect(list.body.records.some((r) => r.id === id)).toBe(true);
    expect(list.body.records.find((r) => r.id === id)!.recordCt).not.toContain(secret);
    const updated = await client.request('PUT', `/api/capsules/${id}`, { recordCt: await ct(keys, { title: 'B', content: secret, openingDate: '2999-01-02' }), formatVersion: 2 }, { 'if-match': String(created.body.version) });
    expect(updated.status).toBe(200);
    const stale = await client.request('PUT', `/api/capsules/${id}`, { recordCt: await ct(keys, {}), formatVersion: 2 }, { 'if-match': String(created.body.version) });
    expect(stale.status).toBe(409);
  });

  it('rejects invalid kind + cross-user isolation', async () => {
    const a = await user(); const b = await user();
    const id = randomUUID();
    const bad = await a.client.request('POST', '/api/capsules', { id, date: DATE, kind: 'entry', recordCt: await ct(a.keys, {}), formatVersion: 2 });
    expect(bad.status).toBe(400);
    await a.client.request('POST', '/api/capsules', { id, date: DATE, kind: 'timecapsule', recordCt: await ct(a.keys, { title: 'A' }), formatVersion: 2 });
    const bList = await b.client.request<{ records: Array<{ id: string }> }>('GET', '/api/capsules');
    expect(bList.body.records.some((r) => r.id === id)).toBe(false);
    const bEdit = await b.client.request('PUT', `/api/capsules/${id}`, { recordCt: await ct(b.keys, {}), formatVersion: 2 }, { 'if-match': '1' });
    expect(bEdit.status).toBe(409);
  });

  it('transactional idempotent opening: concurrent + repeated + no duplicate entry', async () => {
    const { client, keys } = await user();
    const id = randomUUID();
    await client.request('POST', '/api/capsules', { id, date: DATE, kind: 'timecapsule', recordCt: await ct(keys, { title: 'Open', content: 'letter' }), formatVersion: 2 });
    const entryCt = await ct(keys, { title: 'Open', content: 'letter' });
    const results = await Promise.all([
      client.request('POST', `/api/capsules/${id}/open`, { entryCt, date: DATE, formatVersion: 2 }),
      client.request('POST', `/api/capsules/${id}/open`, { entryCt, date: DATE, formatVersion: 2 }),
    ]);
    expect(results.every((r) => r.status === 200)).toBe(true);
    const again = await client.request<{ alreadyOpened: boolean }>('POST', `/api/capsules/${id}/open`, { entryCt, date: DATE, formatVersion: 2 });
    expect(again.status).toBe(200);
    expect(again.body.alreadyOpened).toBe(true);
    const openedId = capsuleOpenedEntryId(id);
    const journal = await client.request<{ entries: Array<{ id: string }> }>('GET', '/api/journal/entries');
    expect(journal.body.entries.filter((e) => e.id === openedId).length).toBe(1);
    const list = await client.request<{ openedIds: string[] }>('GET', '/api/capsules');
    expect(list.body.openedIds).toContain(id);
    const blockedEdit = await client.request('PUT', `/api/capsules/${id}`, { recordCt: entryCt, formatVersion: 2 }, { 'if-match': '1' });
    expect(blockedEdit.status).toBe(409);
  });

  it('trash, restore, permanent delete + persistence', async () => {
    const { client, keys } = await user();
    const id = randomUUID();
    await client.request('POST', '/api/capsules', { id, date: DATE, kind: 'timecapsule', recordCt: await ct(keys, { title: 'Trash' }), formatVersion: 2 });
    expect((await client.request('POST', `/api/capsules/${id}/trash`, {})).status).toBe(200);
    expect((await client.request<{ records: Array<{ id: string }> }>('GET', '/api/capsules')).body.records.some((r) => r.id === id)).toBe(false);
    expect((await client.request<{ records: Array<{ id: string }> }>('GET', '/api/capsules/trash')).body.records.some((r) => r.id === id)).toBe(true);
    expect((await client.request('POST', `/api/capsules/${id}/restore`, {})).status).toBe(200);
    expect((await client.request('DELETE', `/api/capsules/${id}`)).status).toBe(204);
    expect((await client.request<{ records: Array<{ id: string }> }>('GET', '/api/capsules')).body.records.some((r) => r.id === id)).toBe(false);
  });
});
