import { describe, expect, it, vi } from 'vitest';
import { readableStats, wordCount } from '../src/lib/analytics.js';
import { duplicateJournalEntry } from '../src/lib/attachments.js';
import type { JournalRecord, JournalSource } from '../src/lib/journal-source.js';

function sourceWith(overrides: Partial<JournalSource> = {}): JournalSource {
  return {
    listAttachments: async () => [],
    listEntries: async () => [],
    reconstructAttachment: async () => new Uint8Array([1, 2, 3]),
    createAttachment: vi.fn(async (date: string, name: string, size: number, mime: string) => ({
      id: `att-${name}`, kind: 'attachment' as const,
      value: { date, name, sizeBytes: size, mimeType: mime, createdAt: '2026-01-01T00:00:00Z' },
    })),
    createChunk: vi.fn(async () => ({ id: 'chunk', value: {} as never })),
    bindAttachmentManifest: vi.fn(async () => ({ date: '', name: '', sizeBytes: 0, mimeType: '', createdAt: '' })),
    deleteAttachment: vi.fn(async () => 1),
    createEntry: vi.fn(async (date: string) => ({ id: 'copy', kind: 'entry' as const, date, updatedAt: '' })),
    ...overrides,
  } as unknown as JournalSource;
}

describe('Phase 5G: readable text statistics', () => {
  it('ignores Markdown syntax for words, characters and reading time', () => {
    const markdown = '## Heading\n\n**Bold** text with a [link](https://example.com) and `code`.';
    const stats = readableStats(markdown);
    expect(stats.words).toBe(7);
    expect(stats.characters).toBeLessThan(markdown.length);
    expect(stats.minutes).toBe(1);
    expect(readableStats('')).toEqual({ words: 0, characters: 0, minutes: 0 });
    expect(wordCount(markdown)).toBe(stats.words);
  });

  it('counts long entries at whole-minute reading intervals', () => {
    expect(readableStats(Array.from({ length: 210 }, () => 'word').join(' ')).minutes).toBe(2);
  });
});

describe('Phase 5G: journal duplication safety', () => {
  const entry: JournalRecord = {
    id: 'e1', kind: 'entry', date: '2026-06-01', title: 'Original', content: 'Body',
    attachments: ['att-a'], updatedAt: '2026-06-01T10:00:00Z',
  };
  const attachment = {
    id: 'att-a', value: {
      date: '2026-06-01', name: 'photo.png', sizeBytes: 3, mimeType: 'image/png',
      createdAt: '2026-06-01T10:00:00Z',
    },
  };

  it('refuses same-date and occupied-date duplication before uploading', async () => {
    const createAttachment = vi.fn();
    const same = sourceWith({ listAttachments: async () => [attachment], createAttachment });
    await expect(duplicateJournalEntry(same, entry, '2026-06-01')).rejects.toThrow(/same date/);
    expect(createAttachment).not.toHaveBeenCalled();

    const occupiedCreate = vi.fn();
    const occupied = sourceWith({
      listAttachments: async () => [attachment],
      listEntries: async () => [entry],
      createAttachment: occupiedCreate,
    });
    await expect(duplicateJournalEntry(occupied, entry, '2026-06-02')).rejects.toThrow(/already an entry/);
    expect(occupiedCreate).not.toHaveBeenCalled();
  });

  it('rolls back freshly uploaded attachments when entry creation fails', async () => {
    const deleteAttachment = vi.fn(async () => 1);
    const createEntry = vi.fn(async () => { throw new Error('disk full'); });
    const source = sourceWith({ listAttachments: async () => [attachment], deleteAttachment, createEntry });

    await expect(duplicateJournalEntry(source, entry, '2026-06-02')).rejects.toThrow('disk full');
    expect(createEntry).toHaveBeenCalled();
    expect(source.createAttachment).toHaveBeenCalled();
    expect(deleteAttachment).toHaveBeenCalled();
  });
});
