import { describe, expect, it } from 'vitest';
import { filterAndSortJournal, type JournalRecord } from '../src/lib/journal-source.js';

const wordCount = (entry: { content: string }) => entry.content.trim().split(/\s+/).filter(Boolean).length;

const records: JournalRecord[] = [
  { id: 'a', date: '2026-06-01', content: 'a quiet secret about gratitude', title: 'Morning', tags: ['gratitude'], category: 'reflection', mood: 'calm', favourite: true, pinned: false, updatedAt: '2026-06-01T10:00:00Z', createdAt: '2026-06-01T09:00:00Z' },
  { id: 'b', date: '2026-06-01', content: 'secret number two', title: 'Evening', tags: ['dream'], category: 'dreams', mood: 'sad', favourite: false, pinned: true, updatedAt: '2026-06-01T12:00:00Z', createdAt: '2026-06-01T11:00:00Z' },
  { id: 'c', date: '2026-06-02', content: 'unrelated note', title: 'Other', tags: [], updatedAt: '2026-06-02T08:00:00Z', createdAt: '2026-06-02T08:00:00Z' },
];

describe('journal filters', () => {
  it('combines query, tag, category, mood, date and flags', () => {
    expect(filterAndSortJournal(records, { query: 'SECRET', tag: 'gratitude', category: 'reflection', mood: 'calm', from: '2026-06-01', to: '2026-06-01', favouritesOnly: true }, wordCount).map((r) => r.id)).toEqual(['a']);
    expect(filterAndSortJournal(records, { pinnedOnly: true }, wordCount).map((r) => r.id)).toEqual(['b']);
    expect(filterAndSortJournal(records, { query: 'secret' }, wordCount).map((r) => r.id).sort()).toEqual(['a', 'b']);
  });

  it('sorts by modification, creation, title and word count in both directions', () => {
    expect(filterAndSortJournal(records, { sortBy: 'updated', sortDir: 'desc' }, wordCount).map((r) => r.id)).toEqual(['c', 'b', 'a']);
    expect(filterAndSortJournal(records, { sortBy: 'created', sortDir: 'asc' }, wordCount).map((r) => r.id)).toEqual(['a', 'b', 'c']);
    expect(filterAndSortJournal(records, { sortBy: 'title', sortDir: 'asc' }, wordCount).map((r) => r.id)).toEqual(['b', 'a', 'c']);
    expect(filterAndSortJournal(records, { sortBy: 'words', sortDir: 'desc' }, wordCount).map((r) => r.id)).toEqual(['a', 'b', 'c']);
  });

  it('leaves trash filtering to the caller and keeps all records by default', () => {
    expect(filterAndSortJournal(records, {}, wordCount)).toHaveLength(3);
  });
});
