import { describe, expect, it } from 'vitest';
import {
  CONFLICT_DIVIDER,
  markConflicted,
  mergeBoth,
  rowsToFlush,
  type PendingWrite,
} from '../src/lib/outbox.js';

const pending: PendingWrite = {
  date: '2026-11-29',
  contentCt: 'local-ciphertext',
  foodCt: 'food-ciphertext',
  formatVersion: 1,
  version: 3,
};

const server = { contentCt: 'server-ciphertext', foodCt: null, version: 4 };

describe('outbox state machine', () => {
  it('pending → conflicted keeps my ciphertext and records the server snapshot', () => {
    const conflicted = markConflicted(pending, server);
    expect(conflicted.status).toBe('conflicted');
    expect(conflicted.contentCt).toBe(pending.contentCt);
    expect(conflicted.foodCt).toBe(pending.foodCt);
    expect(conflicted.version).toBe(3);
    expect(conflicted.serverContentCt).toBe(server.contentCt);
    expect(conflicted.serverFoodCt).toBeNull();
    expect(conflicted.serverVersion).toBe(4);
  });

  it('conflicted rows stop being retried; other days keep flushing', () => {
    const otherDay: PendingWrite = { ...pending, date: '2026-11-28', status: 'pending' };
    expect(rowsToFlush([markConflicted(pending, server), otherDay])).toEqual([otherDay]);
  });

  it('conflicted → resolved: the rebased row is pending again and flushes', () => {
    const conflicted = markConflicted(pending, server);
    expect(rowsToFlush([conflicted])).toHaveLength(0);
    // Resolution writes a fresh row based on the current server version.
    const resolved: PendingWrite = {
      ...pending,
      contentCt: 'rebased-ciphertext',
      version: server.version,
      status: 'pending',
    };
    expect(markConflicted(resolved, server).version).toBe(4);
    expect(rowsToFlush([resolved])).toEqual([resolved]);
  });
});

describe('Keep both', () => {
  it('appends the server text below mine with a divider', () => {
    expect(mergeBoth('mine', 'server')).toBe(`mine${CONFLICT_DIVIDER}server`);
  });

  it('handles empty sides without leaving a stray divider', () => {
    expect(mergeBoth('mine', '')).toBe('mine');
    expect(mergeBoth('', 'server')).toBe('server');
  });
});
