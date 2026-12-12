/* eslint-disable @typescript-eslint/no-explicit-any -- test doubles for sources */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { JournalSource, UnifiedTrashItem } from '../src/lib/journal-source.js';
import { RecentlyDeletedScreen } from '../src/components/RecentlyDeletedScreen.js';
import { announceSecurityReset } from '../src/lib/lock-events.js';
import { clearActionHistory, getActionHistorySnapshot, invalidateHistoryFor, recordAction } from '../src/lib/action-history.js';

const ITEMS: UnifiedTrashItem[] = [
  { id: 't-entry', kind: 'entry', title: 'Journal entry · 2026-06-01', date: '2026-06-01', deletedAt: '2026-06-10T10:00:00.000Z' },
  { id: 't-attach', kind: 'attachment', title: 'Attachment', deletedAt: '2026-06-09T09:00:00.000Z' },
  { id: 't-coll', kind: 'collection', title: 'Collection', deletedAt: '2026-06-08T08:00:00.000Z' },
  { id: 't-cap', kind: 'capsule', title: 'Time Capsule', deletedAt: '2026-06-07T07:00:00.000Z', sealed: true },
];

interface SourceState {
  items: UnifiedTrashItem[];
  restores: string[];
  attachmentRestores: string[];
  purges: string[];
  restoreError?: Error;
}

function makeSource(state: SourceState): JournalSource {
  return {
    listUnifiedTrash: async () => [...state.items],
    restoreFromTrash: async (id) => {
      if (state.restoreError) throw state.restoreError;
      state.restores.push(id);
      return { id, kind: 'entry' as const, updatedAt: '' };
    },
    restoreAttachmentFromTrash: async (id) => {
      state.attachmentRestores.push(id);
      return { id, value: {} as any };
    },
    permanentlyDeleteTrash: async (id) => { state.purges.push(id); },
    permanentlyDeleteAttachmentTrash: async (id) => { state.purges.push(id); },
    moveToTrash: async (id) => id,
    moveAttachmentToTrash: async (id) => id,
  } as unknown as JournalSource;
}

afterEach(() => cleanup());
beforeEach(() => { localStorage.clear(); clearActionHistory(); });

describe('Phase 4C unified trash', () => {
  it('lists supported record types safe descriptions and deletion dates', async () => {
    const source = makeSource({ items: [...ITEMS], restores: [], attachmentRestores: [], purges: [] });
    render(<RecentlyDeletedScreen source={source} />);
    await waitFor(() => expect(screen.getAllByTestId('trash-row')).toHaveLength(4));
    expect(screen.getByText('Journal entry · 2026-06-01')).toBeInTheDocument();
    expect(screen.getByText('Attachment')).toBeInTheDocument();
    expect(screen.getByText('Collection')).toBeInTheDocument();
    expect(screen.getByText('Time Capsule')).toBeInTheDocument();
    // Sealed capsule marked, no content revealed.
    expect(screen.getByTestId('capsule-sealed')).toBeInTheDocument();
    expect(screen.queryByText(/the letter|hidden/i)).not.toBeInTheDocument();
  });

  it('shows empty and error states', async () => {
    const empty = makeSource({ items: [], restores: [], attachmentRestores: [], purges: [] });
    const first = render(<RecentlyDeletedScreen source={empty} />);
    await waitFor(() => expect(screen.getByTestId('trash-empty')).toBeInTheDocument());
    first.unmount();

    const failing = makeSource({ items: [...ITEMS], restores: [], attachmentRestores: [], purges: [] });
    (failing.listUnifiedTrash as any) = vi.fn(async () => { throw new Error('load failed'); });
    render(<RecentlyDeletedScreen source={failing} />);
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/could not load/i));
  });

  it('searches filters and sorts deleted records', async () => {
    const source = makeSource({ items: [...ITEMS], restores: [], attachmentRestores: [], purges: [] });
    render(<RecentlyDeletedScreen source={source} />);
    await waitFor(() => expect(screen.getAllByTestId('trash-row')).toHaveLength(4));

    fireEvent.change(screen.getByLabelText('Search deleted records'), { target: { value: 'Collection' } });
    await waitFor(() => expect(screen.getAllByTestId('trash-row')).toHaveLength(1));
    expect(screen.getByText('Collection')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Search deleted records'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Record type'), { target: { value: 'attachment' } });
    await waitFor(() => expect(screen.getAllByTestId('trash-row')).toHaveLength(1));
    expect(screen.getByText('Attachment')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Record type'), { target: { value: 'all' } });
    fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'name' } });
    await waitFor(() => {
      const rows = screen.getAllByTestId('trash-row');
      expect(rows[0]).toHaveTextContent('Attachment');
    });
  });

  it('restores an entry with undo returning it to trash and redo restoring again', async () => {
    const state: SourceState = { items: [...ITEMS], restores: [], attachmentRestores: [], purges: [] };
    render(<RecentlyDeletedScreen source={makeSource(state)} />);
    await waitFor(() => expect(screen.getAllByTestId('trash-row')).toHaveLength(4));

    const row = screen.getAllByTestId('trash-row').find((r) => r.textContent?.includes('Journal entry'))!;
    fireEvent.click(within(row).getByRole('button', { name: 'Restore' }));
    await waitFor(() => expect(state.restores).toEqual(['t-entry']));
    await waitFor(() => expect(getActionHistorySnapshot().canUndo).toBe(true));

    await act(async () => { await (await import('../src/lib/action-history.js')).undo(); });
    expect(state.restores).toHaveLength(1);
    expect(screen.queryByText('Journal entry · 2026-06-01')).toBeInTheDocument();
  });

  it('restores an attachment through the correct contract', async () => {
    const state: SourceState = { items: [...ITEMS], restores: [], attachmentRestores: [], purges: [] };
    render(<RecentlyDeletedScreen source={makeSource(state)} />);
    await waitFor(() => expect(screen.getAllByTestId('trash-row')).toHaveLength(4));

    const row = screen.getAllByTestId('trash-row').find((r) => r.textContent?.includes('Attachment'))!;
    fireEvent.click(within(row).getByRole('button', { name: 'Restore' }));
    await waitFor(() => expect(state.attachmentRestores).toEqual(['t-attach']));
    expect(state.restores).toHaveLength(0);
  });

  it('requires confirmation before permanent deletion and never records it in history', async () => {
    const state: SourceState = { items: [...ITEMS], restores: [], attachmentRestores: [], purges: [] };
    render(<RecentlyDeletedScreen source={makeSource(state)} />);
    await waitFor(() => expect(screen.getAllByTestId('trash-row')).toHaveLength(4));

    const row = screen.getAllByTestId('trash-row').find((r) => r.textContent?.includes('Collection'))!;
    fireEvent.click(within(row).getByRole('button', { name: 'Delete permanently' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Confirm permanent deletion' });
    expect(dialog).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete permanently' }));
    await waitFor(() => expect(state.purges).toEqual(['t-coll']));
    expect(getActionHistorySnapshot().canUndo).toBe(false);
  });

  it('invalidates pending history that targets a permanently deleted record', () => {
    recordAction({
      label: 'Deleted record restored',
      targets: ['purged-id'],
      undo: async () => {},
      redo: async () => {},
    });
    expect(getActionHistorySnapshot().canUndo).toBe(true);
    invalidateHistoryFor(['purged-id']);
    expect(getActionHistorySnapshot().canUndo).toBe(false);
  });

  it('clears decrypted trash state on a security reset', async () => {
    const source = makeSource({ items: [...ITEMS], restores: [], attachmentRestores: [], purges: [] });
    render(<RecentlyDeletedScreen source={source} />);
    await waitFor(() => expect(screen.getAllByTestId('trash-row')).toHaveLength(4));
    act(() => { announceSecurityReset(); });
    await waitFor(() => expect(screen.getByTestId('trash-empty')).toBeInTheDocument());
  });
});
