/* eslint-disable @typescript-eslint/no-explicit-any -- mocks intentionally stub private state */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LocalDataSource, VaultOperationCancelled } from '../src/lib/data-source.js';
import { announceSecurityReset, getSecurityEpoch, subscribeSecurityReset } from '../src/lib/lock-events.js';
import { useSession } from '../src/lib/session.js';

describe('security reset signal', () => {
  it('publishes lock, logout and vault-switch resets to subscribers', () => {
    const before = getSecurityEpoch();
    const listener = vi.fn();
    const stop = subscribeSecurityReset(listener);
    announceSecurityReset();
    announceSecurityReset();
    expect(getSecurityEpoch()).toBe(before + 2);
    expect(listener).toHaveBeenCalledTimes(2);
    stop();
    announceSecurityReset();
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('session lock announces a reset and drops keys', () => {
    const listener = vi.fn();
    const stop = subscribeSecurityReset(listener);
    useSession.setState({ username: 'someone', keys: {} as any, selectedDate: '2026-01-01' });
    useSession.getState().lock();
    expect(useSession.getState().keys).toBeNull();
    expect(useSession.getState().username).toBeNull();
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
  });
});

describe('locking with operations in flight', () => {
  let ds: LocalDataSource;

  beforeEach(() => {
    ds = new LocalDataSource({ wipe: async () => {} } as any);
  });

  it('waitForIdle is bounded so auto-lock cannot hang on a stuck transition', async () => {
    (ds as any).vaultTransitionState = 'TRANSITIONING';
    expect(await ds.waitForIdle(20)).toBe(false);
    (ds as any).vaultTransitionState = 'IDLE';
    expect(await ds.waitForIdle(20)).toBe(true);
  });

  it('forceLock clears keys during a transition and discards a late unlock', async () => {
    let settle!: (vault: any) => void;
    const pending = (ds as any).guardedTransition('unlock', async () => {
      const opened = await new Promise((resolve) => { settle = resolve; });
      (ds as any).vault = opened;
      return opened;
    });
    expect((ds as any).vaultTransitionState).toBe('TRANSITIONING');

    ds.forceLock();
    expect(ds.isUnlocked()).toBe(false);
    const staleVault = { lock: vi.fn() };
    settle(staleVault);

    await expect(pending).rejects.toBeInstanceOf(VaultOperationCancelled);
    expect(staleVault.lock).toHaveBeenCalledTimes(1);
    expect(ds.isUnlocked()).toBe(false);
    expect((ds as any).vaultTransitionState).toBe('IDLE');
  });

  it('a later vault can unlock after a forced lock', async () => {
    ds.forceLock();
    const fresh = { id: 'fresh', lock: vi.fn() };
    await (ds as any).guardedTransition('unlock', async () => { (ds as any).vault = fresh; });
    expect(ds.isUnlocked()).toBe(true);
    ds.forceLock();
    expect(fresh.lock).toHaveBeenCalledTimes(1);
    expect(ds.isUnlocked()).toBe(false);
  });
});
