import { beforeEach, describe, expect, it, vi } from 'vitest';

interface WireRecord {
  id: string;
  date: string;
  kind: 'entry';
  recordCt: string;
  formatVersion: number;
  version: number;
  updatedAt: string;
  deletedAt: string | null;
}

const records = new Map<string, WireRecord>();
const ifMatch: string[] = [];

vi.mock('../src/lib/api.js', () => ({
  ApiError: class ApiError extends Error {},
  api: async (path: string, init: RequestInit = {}) => {
    if (path === '/journal/entries' && init.method === 'POST') {
      const body = JSON.parse(init.body as string) as WireRecord;
      const saved = { ...body, version: 1, updatedAt: new Date().toISOString(), deletedAt: null };
      records.set(body.id, saved);
      return saved;
    }
    if (path === '/journal/entries') return { entries: [...records.values()] };
    const match = /^\/journal\/entries\/([^/]+)$/.exec(path);
    if (match && (!init.method || init.method === 'GET')) {
      const found = records.get(match[1]!);
      if (!found) throw new Error('not found');
      return found;
    }
    throw new Error(`unexpected API call ${path}`);
  },
  put: async (path: string, body: unknown, version?: string) => {
    const match = /^\/journal\/entries\/([^/]+)$/.exec(path);
    if (!match || version === undefined) throw new Error('expected If-Match version');
    const found = records.get(match[1]!);
    if (!found) throw new Error('not found');
    ifMatch.push(version);
    const next = { ...found, ...(body as Partial<WireRecord>), version: found.version + 1 };
    records.set(next.id, next);
    return { data: next };
  },
}));

// Transport mock: real AES-GCM is covered by crypto/vault suites; this test checks
// that the server source writes only opaque ciphertext with a current-version guard.
vi.mock('../src/lib/crypto-client.js', () => ({
  encryptString: async (_key: unknown, value: string) => `opaque:${btoa(value)}`,
  decryptString: async (_key: unknown, blob: string) => atob(blob.replace(/^opaque:/, '')),
}));

import { serverJournalSource } from '../src/lib/server-journal-source.js';

const keys = { content: {}, food: {}, metadata: {} } as never;

describe('Phase 5D.3: server attachment rename', () => {
  beforeEach(() => {
    records.clear();
    ifMatch.length = 0;
  });

  it('renames the encrypted envelope using the current version as If-Match', async () => {
    const source = serverJournalSource(keys);
    const created = await source.createAttachment('2026-06-01', 'old.txt', 3, 'text/plain');
    await source.createChunk(created.id, 0, 1, new Uint8Array([1, 2, 3]), 'old.txt-0');
    await source.bindAttachmentManifest(created.id, 1);

    const renamed = await source.renameAttachment(created.id, 'new.txt');
    expect(renamed.value.name).toBe('new.txt');
    expect(ifMatch).toContain('1');
    expect((await source.listAttachments()).find((item) => item.id === created.id)?.value.name).toBe('new.txt');
    expect(Array.from(await source.reconstructAttachment(created.id))).toEqual([1, 2, 3]);
    expect(records.get(created.id)?.recordCt).toMatch(/^opaque:/);
  });

  it('rejects an empty name without writing to the server', async () => {
    const source = serverJournalSource(keys);
    const created = await source.createAttachment('2026-06-01', 'old.txt', 3, 'text/plain');
    const before = records.get(created.id)?.version;
    await expect(source.renameAttachment(created.id, '  ')).rejects.toThrow(/Invalid attachment name/);
    expect(records.get(created.id)?.version).toBe(before);
    expect(ifMatch).toHaveLength(0);
  });
});
