import { describe, expect, it } from 'vitest';
import { EMPTY_DIARY_META, loadDiaryMeta, saveDiaryMeta, type DiaryMeta } from '../src/lib/diary-meta.js';
import type { JournalRecord, JournalSource } from '../src/lib/journal-source.js';

describe('Phase 5G: Diary metadata persistence', () => {
  it('round-trips title, tags, category, mood, favourite and pin through the encrypted source', async () => {
    const store = new Map<string, JournalRecord>();
    const source = {
      listDrafts: async (date?: string) => [...store.values()].filter((row) => !date || row.date === date),
      createEntry: async (date: string, input: { title: string; content: string }) => {
        const row = { id: 'meta-1', kind: 'entry' as const, date, ...input, updatedAt: '' } as JournalRecord;
        store.set(row.id, row);
        return row;
      },
      updateEntry: async (id: string, patch: { content: string }) => {
        const row = store.get(id)!;
        const next = { ...row, ...patch };
        store.set(id, next);
        return next;
      },
    } as unknown as JournalSource;

    expect(await loadDiaryMeta(source, '2026-06-01')).toEqual(EMPTY_DIARY_META);
    const meta: DiaryMeta = {
      title: 'Quiet Sunday', tags: ['gratitude', 'slow living'], category: 'life',
      mood: 'peace', favourite: true, pinned: false,
    };
    await saveDiaryMeta(source, '2026-06-01', meta);
    expect(await loadDiaryMeta(source, '2026-06-01')).toEqual(meta);
    // Different dates have independent metadata.
    expect(await loadDiaryMeta(source, '2026-06-02')).toEqual(EMPTY_DIARY_META);
    // Metadata drafts are not ordinary entries.
    expect([...store.values()].every((row) => row.title?.startsWith('memoirly-diary-meta:'))).toBe(true);
  });

  it('falls back safely on malformed stored metadata', async () => {
    const source = {
      listDrafts: async () => [{ id: 'm', date: '2026-06-01', title: 'memoirly-diary-meta:2026-06-01', content: 'not-json', updatedAt: '' } as JournalRecord],
    } as unknown as JournalSource;
    expect(await loadDiaryMeta(source, '2026-06-01')).toEqual(EMPTY_DIARY_META);
  });
});
