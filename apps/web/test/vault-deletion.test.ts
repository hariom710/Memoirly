import { describe, expect, it, vi } from 'vitest';
import { deleteVaultSession } from '../src/lib/vault-deletion.js';

describe('vault deletion transition', () => {
  it('invalidates and locks before a failed wipe, then reports recoverable failure', async () => {
    const calls: string[] = [];
    const ds = {
      waitForIdle: async () => { calls.push('wait'); },
      forceLock: () => { calls.push('lock'); },
      wipe: async () => { calls.push('wipe'); throw new Error('disk busy'); },
    };
    const onError = vi.fn();
    await deleteVaultSession(ds as never, () => true, {
      invalidate: () => { calls.push('invalidate'); return 7; },
      onLocked: () => { calls.push('screen-unlock'); },
      onSuccess: () => { calls.push('success'); },
      onError,
    });

    expect(calls).toEqual(['invalidate', 'screen-unlock', 'wait', 'lock', 'wipe']);
    expect(onError).toHaveBeenCalledWith(expect.stringContaining('some records may already have been removed'));
    expect(calls).not.toContain('success');
  });

  it('publishes success only after a completed wipe', async () => {
    const ds = {
      waitForIdle: async () => {},
      forceLock: () => {},
      wipe: async () => {},
    };
    const onSuccess = vi.fn();
    await deleteVaultSession(ds as never, () => true, {
      invalidate: () => 1,
      onLocked: () => {},
      onSuccess,
      onError: vi.fn(),
    });
    expect(onSuccess).toHaveBeenCalledTimes(1);
  });
});
