import { describe, expect, it, vi } from 'vitest';

const journal = {
  id: 'j1', date: '2026-06-01', title: 'Private title', content: 'private body text',
  tags: [], kind: 'entry', updatedAt: '2026-06-01T10:00:00Z',
};
const capsule = {
  id: 'c1', date: '2026-06-01', title: 'Future letter', content: 'sealed letter body',
  tags: [], kind: 'timecapsule', updatedAt: '2026-06-01T10:00:00Z',
};
const profile = {
  id: 'p1', date: '2026-06-01', title: '', content: JSON.stringify({ preferredName: 'Asha' }),
  tags: ['memoirly-private-profile'], kind: 'entry', updatedAt: '2026-06-01T10:00:00Z',
};
const chunk = { id: 'ch1', kind: 'attachment-chunk' };

vi.mock('../src/lib/api.js', () => ({
  api: async (path: string) => {
    if (String(path).startsWith('/journal/entries')) {
      return {
        entries: [journal, capsule, profile, chunk].map((entry) => ({
          id: entry.id, date: entry.date ?? '', recordCt: JSON.stringify(entry), formatVersion: 1,
          version: 1, updatedAt: entry.updatedAt, deletedAt: '2026-06-09T10:00:00Z', kind: 'entry',
        })),
      };
    }
    return {};
  },
  put: async () => {},
}));
vi.mock('../src/lib/crypto-client.js', () => ({
  decryptString: async (_key: unknown, recordCt: string) => recordCt,
  encryptString: async (_key: unknown, value: string) => value,
}));

const { serverJournalSource } = await import('../src/lib/server-journal-source.js');

describe('server unified trash source', () => {
  it('normalizes trashed entries and capsules, excludes private profiles and chunks, and hides sealed content', async () => {
    const source = serverJournalSource({ content: {}, food: {}, metadata: {} } as never);
    const items = await source.listUnifiedTrash();

    expect(items.map((item) => item.kind).sort()).toEqual(['capsule', 'entry']);
    const entry = items.find((item) => item.kind === 'entry')!;
    expect(entry.title).toBe('Private title');
    const sealed = items.find((item) => item.kind === 'capsule')!;
    expect(sealed.title).toBe('Future letter');
    expect(sealed.sealed).toBe(true);
    expect(JSON.stringify(items)).not.toContain('sealed letter body');
    expect(JSON.stringify(items)).not.toContain('memoirly-private-profile');
    expect(items.every((item) => item.deletedAt === '2026-06-09T10:00:00Z')).toBe(true);
  });
});
