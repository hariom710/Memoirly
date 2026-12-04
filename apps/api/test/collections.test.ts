import { randomUUID } from 'node:crypto';
import { encryptString, unlockVault } from '@memoirly/crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { loginUser, makeClient, registerUser } from './helpers.js';

const PASSWORD = 'collections-api-password-123';
const DATE = '2026-06-01';

describe('server Collections API', () => {
  let app: Awaited<ReturnType<typeof buildApp>>;
  beforeAll(async () => { app = await buildApp({ ...loadConfig(), rateLimitEnabled: false }); await app.ready(); });
  async function user() {
    const client = makeClient(app);
    const { username, vault } = await registerUser(client, PASSWORD);
    await loginUser(client, username, PASSWORD);
    return { client, keys: await unlockVault(PASSWORD, vault.envelope) };
  }
  const ct = async (keys: Awaited<ReturnType<typeof user>>['keys'], v: unknown) => encryptString(keys.content, JSON.stringify(v));

  it('create/rename/delete/recovery with ciphertext-only + isolation', async () => {
    const a = await user(); const b = await user();
    const id = randomUUID();
    const secret = 'private collection description';
    const made = await a.client.request<{ version: number }>('POST', '/api/collections', { id, date: DATE, kind: 'collection', recordCt: await ct(a.keys, { title: 'Old', description: secret, entryIds: [] }), formatVersion: 2 });
    expect(made.status).toBe(200);
    const list = await a.client.request<{ records: Array<{ id: string; recordCt: string }> }>('GET', '/api/collections');
    expect(list.body.records.find((r) => r.id === id)!.recordCt).not.toContain(secret);
    const bList = await b.client.request<{ records: Array<{ id: string }> }>('GET', '/api/collections');
    expect(bList.body.records.some((r) => r.id === id)).toBe(false);
    const renamed = await a.client.request('PUT', `/api/collections/${id}`, { recordCt: await ct(a.keys, { title: 'New', description: secret, entryIds: [] }), formatVersion: 2 }, { 'if-match': String(made.body.version) });
    expect(renamed.status).toBe(200);
    const bEdit = await b.client.request('PUT', `/api/collections/${id}`, { recordCt: await ct(b.keys, {}), formatVersion: 2 }, { 'if-match': '1' });
    expect(bEdit.status).toBe(409);
    const badKind = await a.client.request('POST', '/api/capsules', { id: randomUUID(), date: DATE, kind: 'collection', recordCt: await ct(a.keys, {}), formatVersion: 2 });
    expect(badKind.status).toBe(400);
    await a.client.request('POST', `/api/collections/${id}/trash`, {});
    expect((await a.client.request<{ records: Array<{ id: string }> }>('GET', '/api/collections')).body.records.some((r) => r.id === id)).toBe(false);
    expect((await a.client.request<{ records: Array<{ id: string }> }>('GET', '/api/collections/trash')).body.records.some((r) => r.id === id)).toBe(true);
    await a.client.request('POST', `/api/collections/${id}/restore`, {});
    expect((await a.client.request<{ records: Array<{ id: string }> }>('GET', '/api/collections')).body.records.some((r) => r.id === id)).toBe(true);
    await a.client.request('DELETE', `/api/collections/${id}`);
    expect((await a.client.request<{ records: Array<{ id: string }> }>('GET', '/api/collections')).body.records.some((r) => r.id === id)).toBe(false);
  });
});
