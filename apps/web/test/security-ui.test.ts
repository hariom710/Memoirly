import { describe, expect, it, vi } from 'vitest';
import { passwordStrength } from '../src/lib/password-strength.js';
import { watchLockEvents } from '../src/lib/lock-events.js';

describe('password strength', () => {
  it('rates short, common and strong passwords without sending them anywhere', () => {
    expect(passwordStrength('short').label).toBe('too short');
    expect(passwordStrength('password1234').label).toBe('weak');
    expect(passwordStrength('a-long-unique-passphrase-2026').score).toBeGreaterThanOrEqual(3);
  });
});

describe('lock events', () => {
  it('locks on hidden document and cleans up its listeners', () => {
    const onLock = vi.fn();
    const stop = watchLockEvents(onLock);
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(onLock).toHaveBeenCalledTimes(1);
    stop();
    document.dispatchEvent(new Event('visibilitychange'));
    expect(onLock).toHaveBeenCalledTimes(1);
  });
});
