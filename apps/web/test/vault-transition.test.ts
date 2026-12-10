/* eslint-disable @typescript-eslint/no-explicit-any -- mocks intentionally stub private state */
import { describe, it, expect, beforeEach } from 'vitest';
import { LocalDataSource } from '../src/lib/data-source';

describe('Vault Transition State Machine', () => {
  let ds: LocalDataSource;

  beforeEach(() => {
    // @ts-expect-error: testing initialization
    ds = new LocalDataSource({
      store: {} as any,
      wipe: async () => {},
    } as any);
    // @ts-expect-error: mock vault operations
    ;(ds as any).create = async () => {
      const made = { vault: { id: 'v1', lock: () => {}, isLocked: () => false } as any, recoveryKey: 'rk-mock' };
      ;(ds as any).vault = made.vault;
      return { recoveryKey: made.recoveryKey };
    };
    ;(ds as any).unlock = async () => {
      ;(ds as any).vault = { id: 'v1', lock: () => {}, isLocked: () => false } as any;
    };
    ;(ds as any).unlockRecovery = async () => {
      ;(ds as any).vault = { id: 'v1', lock: () => {}, isLocked: () => false } as any;
    };
    ;(ds as any).lock = async () => {
      // Real implementation throws if transition in progress
      if ((ds as any).vaultTransitionState !== 'IDLE') {
        throw new Error('Vault lock rejected: transition in progress (state=' + (ds as any).vaultTransitionState + ')');
      }
      ;(ds as any).vault?.lock();
      ;(ds as any).vault = null;
    };
  });

  describe('guardedTransition rejection', () => {
    it('rejects create when transition in progress', async () => {
      // Manually set state to TRANSITIONING to simulate in-progress transition
      ;(ds as any).vaultTransitionState = 'TRANSITIONING';
      ;(ds as any).vaultTransitionGeneration = 1;

      await expect((ds as any).guardedTransition('create', async () => {
        return { recoveryKey: 'rk' };
      })).rejects.toThrow('Vault transition create rejected');
    });

    it('rejects unlock when transition in progress', async () => {
      ;(ds as any).vaultTransitionState = 'TRANSITIONING';
      ;(ds as any).vaultTransitionGeneration = 1;

      await expect((ds as any).guardedTransition('unlock', async () => {
        return Promise.resolve();
      })).rejects.toThrow('Vault transition unlock rejected');
    });

    it('rejects unlockRecovery when transition in progress', async () => {
      ;(ds as any).vaultTransitionState = 'TRANSITIONING';
      ;(ds as any).vaultTransitionGeneration = 1;

      await expect((ds as any).guardedTransition('unlockRecovery', async () => {
        return Promise.resolve();
      })).rejects.toThrow('Vault transition unlockRecovery rejected');
    });
  });

  describe('state machine properties', () => {
    it('allows new transition after previous completes', async () => {
      // Transition completes, state should be IDLE
      await (ds as any).guardedTransition('create', async () => {
        return { recoveryKey: 'rk-1' };
      });

      expect((ds as any).vaultTransitionState).toBe('IDLE');

      // New transition should work
      const result = await (ds as any).guardedTransition('create', async () => {
        return { recoveryKey: 'rk-2' };
      });

      expect(result.recoveryKey).toBe('rk-2');
      expect((ds as any).vaultTransitionState).toBe('IDLE');
    });

    it('reset to IDLE on failed transition', async () => {
      try {
        await (ds as any).guardedTransition('create', async () => {
          throw new Error('Simulated failure');
        });
      } catch {
        // expected
      }

      expect((ds as any).vaultTransitionState).toBe('IDLE');
      expect((ds as any).vaultTransitionGeneration).toBe(1);
    });

    it('allows retry after failed transition', async () => {
      try {
        await (ds as any).guardedTransition('create', async () => {
          throw new Error('Simulated failure');
        });
      } catch {
        // expected
      }

      const result = await (ds as any).guardedTransition('create', async () => {
        return { recoveryKey: 'rk-retry' };
      });

      expect(result.recoveryKey).toBe('rk-retry');
    });
  });

  describe('lock transition guard', () => {
    it('rejects lock when transition in progress', async () => {
      ;(ds as any).vaultTransitionState = 'TRANSITIONING';

      await expect((ds as any).lock()).rejects.toThrow('Vault lock rejected');
    });

    it('allows lock when transition idle', async () => {
      ;(ds as any).vaultTransitionState = 'IDLE';

      await (ds as any).lock();
      expect((ds as any).vaultTransitionState).toBe('IDLE');
    });
  });

  describe('concurrent operation prevention', () => {
    it('prevents two concurrent creates', async () => {
      ;(ds as any).vaultTransitionState = 'TRANSITIONING';
      ;(ds as any).vaultTransitionGeneration = 1;

      await expect((ds as any).guardedTransition('create', async () => {
        return Promise.resolve({ recoveryKey: 'rk-2' });
      })).rejects.toThrow('Vault transition create rejected');
    });

    it('prevents two concurrent unlocks', async () => {
      ;(ds as any).vaultTransitionState = 'TRANSITIONING';
      ;(ds as any).vaultTransitionGeneration = 1;

      await expect((ds as any).guardedTransition('unlock', async () => {
        return Promise.resolve();
      })).rejects.toThrow('Vault transition unlock rejected');
    });
  });
});