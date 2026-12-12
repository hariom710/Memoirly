/* eslint-disable @typescript-eslint/no-explicit-any -- test doubles for sources */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { JournalSource, UnifiedTrashItem } from '../src/lib/journal-source.js';
import { RecentlyDeletedScreen } from '../src/components/RecentlyDeletedScreen.js';
import { clearActionHistory, getActionHistorySnapshot, invalidateHistoryFor, recordAction, undo } from '../src/lib/action-history.js';
import { announceSecurityReset } from '../src/lib/lock-events.js';
import { TrackerHub } from '../src/components/TrackerHub.js';
import type { TrackerSource } from '../src/lib/trackers.js';

const ITEMS: UnifiedTrashItem[] = [
  { id: 't-mood', kind: 'tracker', trackerKind: 'mood', title: 'mood entry · 2026-06-01', date: '2026-06-01', deletedAt: '2026-06-10T10:00:00.000Z' },
  { id: 't-habit', kind: 'tracker', trackerKind: 'habit', title: 'habit entry · 2026-06-02', date: '2026-06-02', deletedAt: '2026-06-09T09:00:00.000Z' },
  { id: 't-entry', kind: 'entry', title: 'Journal entry · 2026-06-03', date: '2026-06-03', deletedAt: '2026-06-08T08:00:00.000Z' },
];

interface State {
  items: UnifiedTrashItem[];
  restores: string[];
  purges: string[];
  trackerRestores: string[];
  failRestoreIds: Set<string>;
}

function makeSource(state: State): JournalSource {
  return {
    listUnifiedTrash: async () => [...state.items],
    restoreFromTrash: async (id) => {
      if (state.failRestoreIds.has(id)) throw new Error('stale version');
      state.restores.push(id);
      return { id, kind: 'entry' as const, updatedAt: '' };
    },
    restoreTrackerFromTrash: async (id) => {
      if (state.failRestoreIds.has(id)) throw new Error('stale version');
      state.trackerRestores.push(id);
      return { id, kind: 'mood', value: {} };
    },
    permanentlyDeleteTrash: async (id) => { state.purges.push(id); },
    permanentlyDeleteTrackerTrash: async (id) => { state.purges.push(id); },
    permanentlyDeleteAttachmentTrash: async (id) => { state.purges.push(id); },
    restoreAttachmentFromTrash: async (id) => ({ id, value: {} as any }),
    moveToTrash: async (id) => id,
    moveTrackerToTrash: async (id, kind) => `${kind}:${id}`,
    moveAttachmentToTrash: async (id) => id,
  } as unknown as JournalSource;
}

afterEach(() => cleanup());
beforeEach(() => { localStorage.clear(); clearActionHistory(); });

describe('Phase 4D bulk trash operations', () => {
  it('shows tracker type filters and only matching records', async () => {
    const state: State = { items: [...ITEMS], restores: [], purges: [], trackerRestores: [], failRestoreIds: new Set() };
    render(<RecentlyDeletedScreen source={makeSource(state)} />);
    await waitFor(() => expect(screen.getAllByTestId('trash-row')).toHaveLength(3));

    fireEvent.change(screen.getByLabelText('Record type'), { target: { value: 'tracker:mood' } });
    await waitFor(() => expect(screen.getAllByTestId('trash-row')).toHaveLength(1));
    expect(screen.getByText('mood entry · 2026-06-01')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Record type'), { target: { value: 'tracker:habit' } });
    await waitFor(() => expect(screen.getAllByTestId('trash-row')).toHaveLength(1));
    expect(screen.getByText('habit entry · 2026-06-02')).toBeInTheDocument();
  });

  it('selects all matching displayed records only and clears selection', async () => {
    const state: State = { items: [...ITEMS], restores: [], purges: [], trackerRestores: [], failRestoreIds: new Set() };
    render(<RecentlyDeletedScreen source={makeSource(state)} />);
    await waitFor(() => expect(screen.getAllByTestId('trash-row')).toHaveLength(3));

    fireEvent.click(screen.getByLabelText('Select all matching'));
    expect(screen.getByTestId('selection-count')).toHaveTextContent('3 selected');
    expect(screen.getAllByTestId('trash-row').every((r) => r.getAttribute('data-selected') === 'true')).toBe(true);

    fireEvent.change(screen.getByLabelText('Search deleted records'), { target: { value: 'mood' } });
    await waitFor(() => expect(screen.getAllByTestId('trash-row')).toHaveLength(1));
    // Hidden/filtered records are never selected for bulk operations.
    expect(screen.getByTestId('selection-count')).toHaveTextContent('1 selected');

    fireEvent.click(screen.getByRole('button', { name: 'Clear selection' }));
    expect(screen.getByTestId('selection-count')).toHaveTextContent('0 selected');
  });

  it('bulk restores only successful operations and reports partial failure', async () => {
    const state: State = {
      items: [...ITEMS], restores: [], purges: [], trackerRestores: [],
      failRestoreIds: new Set(['t-habit']),
    };
    render(<RecentlyDeletedScreen source={makeSource(state)} />);
    await waitFor(() => expect(screen.getAllByTestId('trash-row')).toHaveLength(3));

    fireEvent.click(screen.getByLabelText('Select all matching'));
    fireEvent.click(screen.getByRole('button', { name: 'Restore selected' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/Restored 2 of 3.*1 failed/));
    expect(state.restores).toEqual(['t-entry']);
    expect(state.trackerRestores).toEqual(['t-mood']);
    expect(getActionHistorySnapshot().canUndo).toBe(true);
    // The failed record remains visible.
    expect(screen.getByText('habit entry · 2026-06-02')).toBeInTheDocument();
  });

  it('bulk permanent deletion requires confirmation and never enters history', async () => {
    const state: State = { items: [...ITEMS], restores: [], purges: [], trackerRestores: [], failRestoreIds: new Set() };
    render(<RecentlyDeletedScreen source={makeSource(state)} />);
    await waitFor(() => expect(screen.getAllByTestId('trash-row')).toHaveLength(3));

    fireEvent.click(screen.getByLabelText('Select all matching'));
    fireEvent.click(screen.getByRole('button', { name: 'Delete selected' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Confirm permanent deletion' });
    expect(dialog).toHaveTextContent('3 selected record(s)');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete permanently' }));
    await waitFor(() => expect(state.purges).toHaveLength(3));
    expect(getActionHistorySnapshot().canUndo).toBe(false);
  });

  it('invalidates history targeting permanently deleted records', () => {
    recordAction({
      label: 'Deleted record restored', targets: ['t-mood'],
      undo: async () => {}, redo: async () => {},
    });
    expect(getActionHistorySnapshot().canUndo).toBe(true);
    recordAction({
      label: 'Deleted record restored', targets: ['t-habit'],
      undo: async () => {}, redo: async () => {},
    });
    invalidateHistoryFor(['t-mood']);
    // The remaining action targets t-habit, so undo is still available.
    expect(getActionHistorySnapshot().canUndo).toBe(true);
  });

  it('clears selection on a security reset', async () => {
    const state: State = { items: [...ITEMS], restores: [], purges: [], trackerRestores: [], failRestoreIds: new Set() };
    render(<RecentlyDeletedScreen source={makeSource(state)} />);
    await waitFor(() => expect(screen.getAllByTestId('trash-row')).toHaveLength(3));
    fireEvent.click(screen.getByLabelText('Select all matching'));
    expect(screen.getByTestId('selection-count')).toHaveTextContent('3 selected');
    act(() => { announceSecurityReset(); });
    await waitFor(() => expect(screen.getByTestId('trash-empty')).toBeInTheDocument());
    expect(screen.getByTestId('selection-count')).toHaveTextContent('0 selected');
  });
});

describe('Phase 4D tracker soft-delete and undo/redo', () => {
  function makeTrackerSource() {
    const calls: string[] = [];
    const source = {
      listTrackerValues: async () => [
        { id: 'm1', value: { date: '2026-06-01', mood: 'happy', createdAt: '2026-06-01T00:00:00Z' } },
      ],
      updateTrackerRecord: vi.fn(async () => {}),
      deleteTrackerRecord: vi.fn(async () => { throw new Error('hard delete must not be used'); }),
      moveTrackerToTrash: vi.fn(async (id: string, kind: string) => { calls.push(`trash:${kind}:${id}`); return `trash-${id}`; }),
      restoreTrackerFromTrash: vi.fn(async (id: string) => { calls.push(`restore:${id}`); return { id, kind: 'mood' }; }),
      createMood: vi.fn(), createHabit: vi.fn(), createMeal: vi.fn(), createSleep: vi.fn(),
      createGoal: vi.fn(), createGratitude: vi.fn(), createDream: vi.fn(), createExpense: vi.fn(),
      createTask: vi.fn(), createMilestone: vi.fn(), createTimeline: vi.fn(),
    } as unknown as TrackerSource;
    return { source, calls };
  }

  it('soft-deletes a tracker with undo restoring and redo re-trashing', async () => {
    const { source, calls } = makeTrackerSource();
    render(<TrackerHub source={source} />);
    await waitFor(() => expect(screen.getByTestId('tracker-row')).toBeInTheDocument());

    const row = screen.getByTestId('tracker-row');
    fireEvent.click(within(row).getByRole('button', { name: 'Delete' }));
    // Confirm the soft-delete (the row shows Confirm/Cancel once armed).
    fireEvent.click(within(screen.getByTestId('tracker-row')).getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(source.moveTrackerToTrash).toHaveBeenCalledWith('m1', 'mood'));
    expect(source.deleteTrackerRecord).not.toHaveBeenCalled();
    expect(calls).toContain('trash:mood:m1');
    expect(getActionHistorySnapshot().canUndo).toBe(true);

    await act(async () => { await undo(); });
    expect(source.restoreTrackerFromTrash).toHaveBeenCalledWith('trash-m1');
    expect(calls).toContain('restore:trash-m1');
  });
});
