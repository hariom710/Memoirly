/* eslint-disable @typescript-eslint/no-explicit-any -- mocked API payloads */
import { describe, expect, it, vi } from 'vitest';

const real = {
  id: 'real-entry', date: '2026-12-11', title: 'Real entry', content: 'ordinary text',
  tags: ['journal'], kind: 'entry', updatedAt: '2026-12-11T10:00:00.000Z',
};
const profile = {
  id: 'profile-entry', date: '2026-12-11', title: '',
  content: JSON.stringify({ preferredName: 'Asha', interests: ['journal'], onboardingDone: true }),
  tags: ['memoirly-private-profile'], kind: 'entry', updatedAt: '2026-12-11T10:00:00.000Z',
};

vi.mock('../src/lib/api.js', () => ({
  api: async (path: string) => {
    if (String(path).startsWith('/journal/entries')) {
      return {
        entries: [real, profile].map((entry) => ({
          id: entry.id, date: entry.date, recordCt: JSON.stringify(entry), formatVersion: 1,
          version: 1, updatedAt: entry.updatedAt, deletedAt: null, kind: 'entry',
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
const { serverProfileSource } = await import('../src/lib/profile.js');

describe('server private profile isolation through production sources', () => {
  const source = serverJournalSource({ content: {}, food: {}, metadata: {} } as any);

  it('excludes the hidden profile from list, search and filtered queries', async () => {
    expect((await source.listEntries()).map((entry) => entry.id)).toEqual(['real-entry']);
    expect((await source.searchEntries('Asha')).map((entry) => entry.id)).toEqual([]);
    expect((await source.queryEntries({})).map((entry) => entry.id)).toEqual(['real-entry']);
  });

  it('still reads the profile through the internal unfiltered accessor', async () => {
    const profileSource = serverProfileSource(source);
    await expect(profileSource.read()).resolves.toMatchObject({ preferredName: 'Asha' });
  });
});
