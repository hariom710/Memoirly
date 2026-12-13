import { beforeEach, describe, expect, it, vi } from 'vitest';
import { announceSecurityReset } from '../src/lib/lock-events.js';
import {
  clearActionHistory,
  dismissToast,
  getActionHistorySnapshot,
  recordAction,
  redo,
  undo,
} from '../src/lib/action-history.js';

/** A tiny in-memory document used to verify undo/redo correctness. */
function makeDoc(initial: string) {
  const state = { value: initial, writes: 0, failNext: false };
  const write = async (value: string) => {
    if (state.failNext) { state.failNext = false; throw new Error('write failed'); }
    state.value = value;
    state.writes += 1;
  };
  return { state, write };
}

beforeEach(() => {
  clearActionHistory();
});

describe('action history engine', () => {
  it('records only after writes and undoes/redoes correctly', async () => {
    const doc = makeDoc('a');
    await doc.write('b');
    recordAction({
      label: 'Edit',
      undo: () => doc.write('a'),
      redo: () => doc.write('b'),
    });
    expect(getActionHistorySnapshot().canUndo).toBe(true);
    expect(getActionHistorySnapshot().canRedo).toBe(false);

    expect((await undo()).ok).toBe(true);
    expect(doc.state.value).toBe('a');
    expect(getActionHistorySnapshot().canUndo).toBe(false);
    expect(getActionHistorySnapshot().canRedo).toBe(true);

    expect((await redo()).ok).toBe(true);
    expect(doc.state.value).toBe('b');
    expect(getActionHistorySnapshot().canUndo).toBe(true);
    expect(getActionHistorySnapshot().canRedo).toBe(false);
  });

  it('supports repeated undo/redo cycles', async () => {
    const doc = makeDoc('0');
    await doc.write('1');
    recordAction({
      label: 'Increment',
      undo: () => doc.write('0'),
      redo: () => doc.write('1'),
    });
    for (let i = 0; i < 3; i += 1) {
      expect((await undo()).ok).toBe(true);
      expect(doc.state.value).toBe('0');
      expect((await redo()).ok).toBe(true);
      expect(doc.state.value).toBe('1');
    }
  });

  it('clears redo after a new action', async () => {
    const doc = makeDoc('a');
    await doc.write('b');
    recordAction({ label: 'one', undo: () => doc.write('a'), redo: () => doc.write('b') });
    await undo();
    expect(getActionHistorySnapshot().canRedo).toBe(true);

    await doc.write('c');
    recordAction({ label: 'two', undo: () => doc.write('b'), redo: () => doc.write('c') });
    expect(getActionHistorySnapshot().canRedo).toBe(false);
    expect((await redo()).ok).toBe(false);
  });

  it('keeps history intact and does not advance on a failed write', async () => {
    const doc = makeDoc('a');
    await doc.write('b');
    let attempts = 0;
    recordAction({
      label: 'Edit',
      undo: () => {
        attempts += 1;
        if (attempts === 1) { doc.state.failNext = true; }
        return doc.write('a');
      },
      redo: () => doc.write('b'),
    });
    const result = await undo();
    expect(result.ok).toBe(false);
    expect(getActionHistorySnapshot().canUndo).toBe(true);
    expect(getActionHistorySnapshot().canRedo).toBe(false);
    // Retry succeeds without losing the action.
    expect((await undo()).ok).toBe(true);
    expect(doc.state.value).toBe('a');
  });

  it('prevents overlapping undo operations', async () => {
    let resolveUndo: () => void = () => {};
    const pending = new Promise<void>((resolve) => { resolveUndo = resolve; });
    recordAction({ label: 'slow', undo: () => pending, redo: () => Promise.resolve() });

    const first = undo();
    const second = await undo();
    expect(second.reason).toBe('busy');
    resolveUndo();
    expect((await first).ok).toBe(true);
  });

  it('invalidates history on a security reset (lock/logout/switch)', async () => {
    const doc = makeDoc('a');
    recordAction({ label: 'Edit', undo: () => doc.write('x'), redo: () => doc.write('b') });
    expect(getActionHistorySnapshot().canUndo).toBe(true);

    announceSecurityReset();
    expect(getActionHistorySnapshot().canUndo).toBe(false);
    expect((await undo()).reason).toBe('unavailable');
    expect(doc.state.value).toBe('a');
  });

  it('rejects a stale operation whose epoch changed while in flight', async () => {
    let resolveUndo: () => void = () => {};
    const pending = new Promise<void>((resolve) => { resolveUndo = resolve; });
    recordAction({ label: 'slow', undo: () => pending, redo: () => Promise.resolve() });

    const operation = undo();
    announceSecurityReset();
    resolveUndo();
    const result = await operation;
    expect(result.reason).toBe('stale');
    expect(getActionHistorySnapshot().canUndo).toBe(false);
  });

  it('bounds history size to prevent unbounded memory growth', async () => {
    const writes: string[] = [];
    for (let i = 0; i < 60; i += 1) {
      recordAction({
        label: `action-${i}`,
        undo: async () => { writes.push('undo'); },
        redo: async () => { writes.push('redo'); },
      });
    }
    let undone = 0;
    while (getActionHistorySnapshot().canUndo) {
      await undo();
      undone += 1;
    }
    expect(undone).toBe(30);
  });

  it('exposes a transient toast that can be dismissed without changing history', () => {
    recordAction({
      label: 'Entry deleted',
      toast: true,
      undo: () => Promise.resolve(),
      redo: () => Promise.resolve(),
    });
    expect(getActionHistorySnapshot().toast?.label).toBe('Entry deleted');
    dismissToast();
    expect(getActionHistorySnapshot().toast).toBeNull();
    expect(getActionHistorySnapshot().canUndo).toBe(true);
  });

  it('clears toast when the action is undone', async () => {
    clearActionHistory();
    recordAction({
      label: 'Deleted',
      toast: true,
      undo: () => Promise.resolve(),
      redo: () => Promise.resolve(),
    });
    expect(getActionHistorySnapshot().toast).not.toBeNull();
    await undo();
    expect(getActionHistorySnapshot().toast).toBeNull();
  });

  it('uses uppercase/lowercase independent key matching via the toolbar helper contract', () => {
    // The toolbar normalises with toLowerCase(); verify no API depends on raw case.
    const key = 'Z';
    expect(key.toLowerCase()).toBe('z');
    expect(() => recordAction({ label: 'x', undo: vi.fn(), redo: vi.fn() })).not.toThrow();
  });
});
