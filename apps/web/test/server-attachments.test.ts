import { beforeEach, describe, expect, it, vi } from 'vitest';

interface WireRecord {
  id: string;
  date: string;
  kind: 'entry' | 'draft';
  recordCt: string;
  formatVersion: number;
  version: number;
}

const records = new Map<string, WireRecord>();

vi.mock('../src/lib/api.js', () => ({
  ApiError: class ApiError extends Error {},
  api: async (path: string, init: RequestInit = {}) => {
    if (path === '/journal/entries' && init.method === 'POST') {
      const body = JSON.parse(init.body as string) as WireRecord;
      if (records.has(body.id)) throw new Error('duplicate');
      const saved = { ...body, version: 1 };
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
  put: async () => ({ data: undefined }),
  post: async () => ({ data: undefined }),
}));

// Transport mock: this test exercises server-source logic; real AES-GCM is covered
// by the crypto and vault suites. The API still only receives an opaque string.
vi.mock('../src/lib/crypto-client.js', () => ({
  encryptString: async (_key: unknown, value: string) => `opaque:${btoa(value)}`,
  decryptString: async (_key: unknown, blob: string) => atob(blob.replace(/^opaque:/, '')),
}));

import { serverJournalSource } from '../src/lib/server-journal-source.js';

const keys = { content: {}, food: {}, metadata: {} } as never;

describe('server-mode attachment storage', () => {
  beforeEach(() => records.clear());

  it('stores ciphertext-only envelopes and reconstructs binary content', async () => {
    const source = serverJournalSource(keys);
    const attachment = await source.createAttachment('2026-06-01', 'report.pdf', 6, 'application/pdf');
    expect(attachment.value.name).toBe('report.pdf');
    const part1 = new Uint8Array([1, 2, 3]);
    const part2 = new Uint8Array([4, 5, 6]);
    await source.createChunk(attachment.id, 0, 2, part1, 'c0');
    await source.createChunk(attachment.id, 1, 2, part2, 'c1');

    for (const stored of records.values()) {
      expect(stored.recordCt).toMatch(/^opaque:/);
      expect(stored.recordCt).not.toContain('report.pdf');
    }
    expect(await source.listAttachments()).toHaveLength(1);
    expect(await source.listChunks(attachment.id)).toHaveLength(2);
    expect(await source.reconstructAttachment(attachment.id)).toEqual(new Uint8Array([1, 2, 3, 4, 5, 6]));
  });

  it('rejects missing, duplicate and corrupted chunks', async () => {
    const source = serverJournalSource(keys);
    const attachment = await source.createAttachment('2026-06-01', 'partial.bin', 4, 'application/octet-stream');
    await source.createChunk(attachment.id, 0, 2, new Uint8Array([1, 2]), 'c0');
    await expect(source.reconstructAttachment(attachment.id)).rejects.toThrow('Missing or extra chunks');
    await expect(source.createChunk(attachment.id, 0, 2, new Uint8Array([3, 4]), 'dup')).rejects.toThrow('Duplicate chunk');
    await source.createChunk(attachment.id, 1, 2, new Uint8Array([3, 4]), 'c1');
    const chunks = await source.listChunks(attachment.id);
    const first = records.get(chunks[0]!.id)!;
    const parsed = JSON.parse(atob(first.recordCt.replace(/^opaque:/, ''))) as { contentHash: string };
    parsed.contentHash = 'corrupted';
    first.recordCt = `opaque:${btoa(JSON.stringify(parsed))}`;
    await expect(source.reconstructAttachment(attachment.id)).rejects.toThrow('Content hash mismatch');
  });

  it('does not expose attachment envelopes as journal entries', async () => {
    const source = serverJournalSource(keys);
    await source.createAttachment('2026-06-01', 'hidden.bin', 2, 'application/octet-stream');
    expect(await source.listEntries()).toHaveLength(0);
    expect(await source.listAttachments()).toHaveLength(1);
  });
});
