import { HttpError } from '../errors.js';

interface Attempts {
  count: number;
  lockedUntil: number;
}

const attempts = new Map<string, Attempts>();
const MAX_FAILURES = 3;
const BASE_DELAY_MS = 30_000;
const MAX_DELAY_MS = 300_000;

export function assertNotLocked(username: string): void {
  const state = attempts.get(username);
  if (state && state.lockedUntil > Date.now()) {
    throw new HttpError(429, 'Too many failed logins — try again later');
  }
}

export function recordFailure(username: string): void {
  const state = attempts.get(username) ?? { count: 0, lockedUntil: 0 };
  state.count += 1;
  if (state.count >= MAX_FAILURES) {
    const delay = Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** (state.count - MAX_FAILURES));
    state.lockedUntil = Date.now() + delay;
  }
  attempts.set(username, state);
}

export function clearFailures(username: string): void {
  attempts.delete(username);
}
