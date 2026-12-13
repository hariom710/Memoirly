import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { EntryAttachments } from '../src/components/EntryAttachments.js';
import { AttachmentUpload } from '../src/components/AttachmentUpload.js';
import { copyAttachmentsToDate } from '../src/lib/attachments.js';
import { duplicateDiaryEntry } from '../src/lib/entry-duplication.js';
import { announceSecurityReset } from '../src/lib/lock-events.js';
import type { JournalSource } from '../src/lib/journal-source.js';
import type { AttachmentValue } from '@memoirly/vault';

vi.mock('../src/lib/crypto-client.js', () => ({
  encryptString: async (_key: unknown, text: string) => `ct:${text}`,
  decryptString: async (_key: unknown, blob: string) => String(blob).replace(/^ct:/, ''),
}));

const OWNER = '2026-06-01';
const FOREIGN = '2026-06-02';

function value(name: string, mime: string, sizeBytes: number, date = OWNER): AttachmentValue {
  return { date, name, sizeBytes, mimeType: mime, createdAt: new Date().toISOString() };
}

function mockSource(overrides: Partial<JournalSource> = {}): JournalSource {
  let sequence = 0;
  const base = {
    createAttachment: vi.fn(async (date: string, name: string, size: number, mime: string) => ({
      id: `new-${++sequence}`,
      kind: 'attachment' as const,
      value: value(name, mime, size, date),
    })),
    createChunk: vi.fn(async () => ({ id: 'chunk', value: {} as never })),
    bindAttachmentManifest: vi.fn(async () => value('x', 'application/octet-stream', 0)),
    deleteAttachment: vi.fn(async () => 1),
    moveAttachmentToTrash: vi.fn(async (id: string) => `trash-${id}`),
    reconstructAttachment: vi.fn(async () => new Uint8Array([1, 2, 3])),
    listAttachments: vi.fn(async () => []),
    listAttachmentTrash: vi.fn(async () => []),
    restoreAttachmentFromTrash: vi.fn(async () => ({ id: 'x', value: value('x', 'text/plain', 1, OWNER) })),
    permanentlyDeleteAttachmentTrash: vi.fn(async () => {}),
    renameAttachment: vi.fn(async (id: string, name: string) => ({ id, value: { ...value(name, 'text/plain', 1, OWNER) } })),
  };
  return { ...base, ...overrides } as unknown as JournalSource;
}

describe('Phase 5D.3: attachment duplication ownership', () => {
  it('copies attachments to a new owner date with fresh ids and bound chunks', async () => {
    const original = { id: 'original-1', value: value('notes.txt', 'text/plain', 3) };
    const source = mockSource({ listAttachments: vi.fn(async () => [original]) });

    const ids = await copyAttachmentsToDate(source, OWNER, FOREIGN);

    expect(ids).toHaveLength(1);
    expect(ids[0]).not.toBe('original-1');
    expect(source.reconstructAttachment).toHaveBeenCalledWith('original-1');
    expect(source.createAttachment).toHaveBeenCalledWith(FOREIGN, 'notes.txt', 3, 'text/plain', undefined);
    expect(source.createChunk).toHaveBeenCalled();
    expect(source.bindAttachmentManifest).toHaveBeenCalled();
  });

  it('is a no-op when source and destination dates match', async () => {
    const source = mockSource();
    expect(await copyAttachmentsToDate(source, OWNER, OWNER)).toEqual([]);
    expect(source.createAttachment).not.toHaveBeenCalled();
  });

  it('cleans up partial chunks when a copy fails (no orphans)', async () => {
    const source = mockSource({
      listAttachments: vi.fn(async () => [{ id: 'original-1', value: value('notes.txt', 'text/plain', 3) }]),
      createChunk: vi.fn(async () => { throw new Error('disk full'); }),
    });
    await expect(copyAttachmentsToDate(source, OWNER, FOREIGN)).rejects.toThrow('disk full');
    expect(source.deleteAttachment).toHaveBeenCalled();
  });
});

describe('Phase 5D.3: entry duplication', () => {
  const keys = { content: {}, food: {} } as never;

  it('creates a new encrypted entry at the target date and leaves the original intact', async () => {
    const entries = new Map<string, unknown>([[OWNER, { contentCt: 'ct:original' }]]);
    const source = mockSource({
      listAttachments: vi.fn(async () => [{ id: 'original-att', value: value('note.txt', 'text/plain', 3) }]),
    });
    const { payload, copiedAttachmentIds } = await duplicateDiaryEntry({
      source, keys, fromDate: OWNER, toDate: FOREIGN,
      content: 'original body', food: '', formatVersion: 1,
      fetchEntry: async (date) => entries.get(date) ?? null,
      writeEntry: async (date, body) => { entries.set(date, body); },
      deleteEntry: async (date) => { entries.delete(date); },
    });

    expect(entries.has(OWNER)).toBe(true);
    expect(entries.get(FOREIGN)).toEqual(payload);
    expect(payload.contentCt).toBe('ct:original body');
    expect(copiedAttachmentIds).toHaveLength(1);
    expect(copiedAttachmentIds[0]).not.toBe('original-att');
  });

  it('refuses to overwrite an occupied date, reuse the source date or use an invalid date', async () => {
    const source = mockSource();
    const base = {
      source, keys, fromDate: OWNER, content: 'body', food: '', formatVersion: 1,
      fetchEntry: async (date: string) => (date === FOREIGN ? {} : null),
      writeEntry: vi.fn(),
      deleteEntry: vi.fn(),
    };
    await expect(duplicateDiaryEntry({ ...base, toDate: FOREIGN })).rejects.toThrow(/already an entry/);
    await expect(duplicateDiaryEntry({ ...base, toDate: OWNER, fetchEntry: async () => null })).rejects.toThrow(/same date/);
    await expect(duplicateDiaryEntry({ ...base, toDate: 'bad-date', fetchEntry: async () => null })).rejects.toThrow(/valid date/);
    expect(base.writeEntry).not.toHaveBeenCalled();
  });

  it('rolls back the new entry if attachment copying fails', async () => {
    const source = mockSource({
      listAttachments: vi.fn(async () => [{ id: 'original-att', value: value('note.txt', 'text/plain', 3) }]),
      createChunk: vi.fn(async () => { throw new Error('storage full'); }),
    });
    const entries = new Map<string, unknown>();
    await expect(duplicateDiaryEntry({
      source, keys, fromDate: OWNER, toDate: FOREIGN,
      content: 'body', food: '', formatVersion: 1,
      fetchEntry: async () => null,
      writeEntry: async (date, body) => { entries.set(date, body); },
      deleteEntry: async (date) => { entries.delete(date); },
    })).rejects.toThrow('storage full');

    expect(entries.has(FOREIGN)).toBe(false);
    expect(source.deleteAttachment).toHaveBeenCalled();
  });
});

describe('Phase 5D.3: entry-scoped attachment UI', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => cleanup());

  it('lists only attachments owned by the entry date', async () => {
    const source = mockSource({
      listAttachments: vi.fn(async () => [
        { id: 'owned', value: value('mine.txt', 'text/plain', 3, OWNER) },
        { id: 'foreign', value: value('theirs.txt', 'text/plain', 3, FOREIGN) },
      ]),
    });
    render(<EntryAttachments source={source} date={OWNER} />);
    await waitFor(() => expect(screen.getByText('mine.txt')).toBeInTheDocument());
    expect(screen.queryByText('theirs.txt')).not.toBeInTheDocument();
  });

  it('renames an owned attachment through the encrypted source', async () => {
    const source = mockSource({
      listAttachments: vi.fn(async () => [{ id: 'owned', value: value('mine.txt', 'text/plain', 3, OWNER) }]),
    });
    render(<EntryAttachments source={source} date={OWNER} />);
    await waitFor(() => expect(screen.getByText('mine.txt')).toBeInTheDocument());
    fireEvent.click(screen.getByText('Rename'));
    fireEvent.change(screen.getByLabelText('New name'), { target: { value: 'renamed.txt' } });
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(source.renameAttachment).toHaveBeenCalledWith('owned', 'renamed.txt'));
  });

  it('removes via attachment trash and never hard-deletes a referenced attachment', async () => {
    const source = mockSource({
      listAttachments: vi.fn(async () => [{ id: 'owned', value: value('photo.png', 'image/png', 3, OWNER) }]),
    });
    render(<EntryAttachments source={source} date={OWNER} />);
    await waitFor(() => expect(screen.getByTestId('photo-gallery')).toBeInTheDocument());
    fireEvent.click(screen.getByText('Remove'));
    await waitFor(() => expect(source.moveAttachmentToTrash).toHaveBeenCalledWith('owned'));
    expect(source.deleteAttachment).not.toHaveBeenCalled();
  });

  it('clears decrypted attachment state on security reset', async () => {
    const source = mockSource({
      listAttachments: vi.fn(async () => [{ id: 'owned', value: value('mine.txt', 'text/plain', 3, OWNER) }]),
    });
    render(<EntryAttachments source={source} date={OWNER} />);
    await waitFor(() => expect(screen.getByText('mine.txt')).toBeInTheDocument());
    announceSecurityReset();
    await waitFor(() => expect(screen.queryByText('mine.txt')).not.toBeInTheDocument());
    expect(screen.getByTestId('entry-attachments-empty')).toBeInTheDocument();
  });
});

describe('Phase 5D.3: upload retry', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => cleanup());

  it('retries a failed upload with the retained file and a fresh controller', async () => {
    let attempts = 0;
    const source = mockSource({
      createAttachment: vi.fn(async (date: string, name: string, size: number, mime: string) => {
        attempts += 1;
        if (attempts === 1) throw new Error('network');
        return { id: `new-${attempts}`, kind: 'attachment' as const, value: value(name, mime, size, date) };
      }),
    });
    const onAttach = vi.fn();
    render(<AttachmentUpload source={source} date={OWNER} onAttach={onAttach} onError={() => {}} />);
    fireEvent.change(screen.getByLabelText('Choose files'), {
      target: { files: [new File([new Uint8Array([1, 2, 3])], 'retry.txt', { type: 'text/plain' })] },
    });
    await waitFor(() => expect(screen.getByText(/network/)).toBeInTheDocument());
    fireEvent.click(screen.getByText('Retry'));
    await waitFor(() => expect(onAttach).toHaveBeenCalled());
    expect(attempts).toBe(2);
  });
});
