import { randomUUID } from 'node:crypto';
import { encryptString, unlockVault } from '@memoirly/crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { loginUser, makeClient, registerUser } from './helpers.js';

const PASSWORD = 'tracker-api-password-123';
const KINDS = ['mood', 'habit', 'meal', 'sleep', 'goal', 'gratitude', 'dream', 'expense', 'task', 'milestone', 'timeline'] as const;
const DATE = '2026-06-01';

interface Wire { id: string; date: string; kind: string; recordCt: string; version: number }

describe('Phase 3 server tracker API', () => {
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeAll(async () => {
    app = await buildApp({ ...loadConfig(), rateLimitEnabled: false });
    await app.ready();
  });

  async function user() {
    const client = makeClient(app);
    const { username, vault } = await registerUser(client, PASSWORD);
    await loginUser(client, username, PASSWORD);
    const keys = await unlockVault(PASSWORD, vault.envelope);
    return { client, username, keys };
  }

  it('CRUD + ciphertext-only storage for all 11 kinds', async () => {
    const { client, keys } = await user();
    for (const kind of KINDS) {
      const id = randomUUID();
      const secret = `secret-${kind}-${randomUUID()}`;
      const value = { date: DATE, text: secret };
      const created = await client.request<Wire>('POST', '/api/trackers', {
        id, date: DATE, kind, recordCt: await encryptString(keys.content, JSON.stringify(value)), formatVersion: 2,
      });
      expect(created.status).toBe(200);
      expect(created.body.kind).toBe(kind);
      expect(created.body.recordCt).not.toContain(secret);

      const list = await client.request<{ records: Wire[] }>('GET', `/api/trackers?kind=${kind}`);
      expect(list.status).toBe(200);
      expect(list.body.records.some((r) => r.id === id)).toBe(true);
      expect(list.body.records.find((r) => r.id === id)!.recordCt).not.toContain(secret);

      const updated = await client.request<Wire>('PUT', `/api/trackers/${id}`, {
        kind, recordCt: await encryptString(keys.content, JSON.stringify({ date: DATE, text: 'updated' })), formatVersion: 2,
      }, { 'if-match': String(created.body.version) });
      expect(updated.status).toBe(200);
      expect(updated.body.version).toBe(created.body.version + 1);

      const del = await client.request('DELETE', `/api/trackers/${id}?kind=${kind}`);
      expect(del.status).toBe(204);
      const after = await client.request<{ records: Wire[] }>('GET', `/api/trackers?kind=${kind}`);
      expect(after.body.records.some((r) => r.id === id)).toBe(false);
    }
  });

  it('rejects invalid kind and mismatched kind/identity', async () => {
    const { client, keys } = await user();
    const id = randomUUID();
    const recordCt = await encryptString(keys.content, JSON.stringify({ date: DATE }));
    const bad = await client.request('POST', '/api/trackers', { id, date: DATE, kind: 'entry', recordCt, formatVersion: 2 });
    expect(bad.status).toBe(400);
    const made = await client.request<Wire>('POST', '/api/trackers', { id, date: DATE, kind: 'mood', recordCt, formatVersion: 2 });
    expect(made.status).toBe(200);
    const wrongUpdate = await client.request('PUT', `/api/trackers/${id}`, { kind: 'habit', recordCt, formatVersion: 2 }, { 'if-match': String(made.body.version) });
    expect(wrongUpdate.status).toBe(409);
    const wrongDelete = await client.request('DELETE', `/api/trackers/${id}?kind=habit`);
    expect(wrongDelete.status).toBe(404);
    const list = await client.request<{ records: Wire[] }>('GET', '/api/trackers?kind=mood');
    expect(list.body.records.some((r) => r.id === id)).toBe(true);
  });

  it('enforces cross-user isolation + conflict versions', async () => {
    const a = await user();
    const b = await user();
    const id = randomUUID();
    const ct = await encryptString(a.keys.content, JSON.stringify({ date: DATE }));
    const made = await a.client.request<Wire>('POST', '/api/trackers', { id, date: DATE, kind: 'gratitude', recordCt: ct, formatVersion: 2 });
    expect(made.status).toBe(200);
    const bList = await b.client.request<{ records: Wire[] }>('GET', '/api/trackers?kind=gratitude');
    expect(bList.body.records.some((r) => r.id === id)).toBe(false);
    const bUpdate = await b.client.request('PUT', `/api/trackers/${id}`, { kind: 'gratitude', recordCt: ct, formatVersion: 2 }, { 'if-match': String(made.body.version) });
    expect(bUpdate.status).toBe(409);
    const bDelete = await b.client.request('DELETE', `/api/trackers/${id}?kind=gratitude`);
    expect(bDelete.status).toBe(404);

    const stale = await a.client.request('PUT', `/api/trackers/${id}`, { kind: 'gratitude', recordCt: ct, formatVersion: 2 }, { 'if-match': '1' });
    expect(stale.status).toBe(200);
    const stale2 = await a.client.request('PUT', `/api/trackers/${id}`, { kind: 'gratitude', recordCt: ct, formatVersion: 2 }, { 'if-match': '1' });
    expect(stale2.status).toBe(409);
  });

  it('persists after logout + login', async () => {
    const { client, username, keys } = await user();
    const id = randomUUID();
    const ct = await encryptString(keys.content, JSON.stringify({ date: DATE, text: 'persisted' }));
    await client.request('POST', '/api/trackers', { id, date: DATE, kind: 'dream', recordCt: ct, formatVersion: 2 });
    await client.request('POST', '/api/auth/logout', {});
    await loginUser(client, username, PASSWORD);
    const list = await client.request<{ records: Wire[] }>('GET', '/api/trackers?kind=dream');
    expect(list.body.records.some((r) => r.id === id)).toBe(true);
  });

  it('generic update/delete cannot touch journal entries or other kinds', async () => {
    const { client, keys } = await user();
    const id = randomUUID();
    const ct = await encryptString(keys.content, JSON.stringify({ kind: 'entry', date: DATE, title: 'journal' }));
    await client.request('POST', '/api/journal/entries', { id, date: DATE, kind: 'entry', recordCt: ct, formatVersion: 2 });
    const update = await client.request('PUT', `/api/trackers/${id}`, { kind: 'mood', recordCt: ct, formatVersion: 2 }, { 'if-match': '1' });
    expect(update.status).toBe(409);
    const del = await client.request('DELETE', `/api/trackers/${id}?kind=mood`);
    expect(del.status).toBe(404);
    const journal = await client.request<{ entries: Wire[] }>('GET', '/api/journal/entries');
    expect(journal.body.entries.some((e) => e.id === id)).toBe(true);
  });

  it('backup export includes tracker records (encrypted)', async () => {
    const { client, keys } = await user();
    const id = randomUUID();
    const secret = 'backup-secret';
    await client.request('POST', '/api/trackers', { id, date: DATE, kind: 'task', recordCt: await encryptString(keys.content, JSON.stringify({ date: DATE, text: secret })), formatVersion: 2 });
    const exported = await client.request<{ envelope?: string; journalEntries?: Wire[] }>('GET', '/api/account/export');
    expect(exported.status).toBe(200);
    expect(JSON.stringify(exported.body)).not.toContain(secret);
    expect(exported.body.journalEntries?.some((e) => e.id === id)).toBe(true);
  });
});
