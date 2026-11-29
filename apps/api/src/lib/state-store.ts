import { randomUUID } from 'node:crypto';

export interface PendingLogin {
  state: string;
  userId?: string;
  username: string;
  clientType: 'web' | 'native';
  ip: string;
}

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

/** Pair throttling can reject; the account-wide control only adds a small delay. */
export interface LoginThrottle {
  allowed: boolean;
  retryAfterSeconds: number;
  delayMs: number;
}

export const PAIR_BASE_BACKOFF_MS = 1_000;
export const PAIR_MAX_BACKOFF_MS = 15 * 60_000;
export const ACCOUNT_MAX_DELAY_MS = 3_000;
export const THROTTLE_TTL_MS = PAIR_MAX_BACKOFF_MS;

export const pairKey = (username: string, ip: string) => `p:${username}:${ip}`;
export const accountKey = (username: string) => `a:${username}`;

/** 1 s, 2 s, 4 s … capped at 15 minutes, per (username, client IP). */
export const pairBackoff = (failures: number): number =>
  Math.min(PAIR_MAX_BACKOFF_MS, PAIR_BASE_BACKOFF_MS * 2 ** Math.max(0, failures - 1));

/** Gentle, capped progressive delay for all attempts against one account. */
export const accountDelay = (failures: number): number =>
  Math.min(ACCOUNT_MAX_DELAY_MS, 250 * 2 ** Math.max(0, failures - 2));

/** Ephemeral auth state. Multiple API instances must use a shared implementation. */
export interface StateStore {
  saveLoginState(
    state: string,
    userId: string | undefined,
    username: string,
    clientType: 'web' | 'native',
    ip: string,
  ): Promise<string>;
  takeLoginState(id: string): Promise<PendingLogin | undefined>;
  checkLoginThrottle(username: string, ip: string): Promise<LoginThrottle>;
  recordLoginFailure(username: string, ip: string): Promise<void>;
  clearLoginFailures(username: string, ip: string): Promise<void>;
  checkRateLimit(key: string, max: number, windowMs: number): Promise<RateLimitResult>;
}

interface ThrottleRow {
  count: number;
  blockedUntil: number;
  updatedAt: number;
}

const emptyRow = (): ThrottleRow => ({ count: 0, blockedUntil: 0, updatedAt: 0 });

export class MemoryStateStore implements StateStore {
  private logins = new Map<string, PendingLogin & { expiresAt: number }>();
  private throttles = new Map<string, ThrottleRow>();
  private limits = new Map<string, { count: number; windowStart: number }>();

  private row(key: string): ThrottleRow {
    const row = this.throttles.get(key) ?? emptyRow();
    if (row.updatedAt && Date.now() - row.updatedAt > THROTTLE_TTL_MS) {
      this.throttles.delete(key);
      return emptyRow();
    }
    return row;
  }

  async saveLoginState(
    state: string,
    userId: string | undefined,
    username: string,
    clientType: 'web' | 'native',
    ip: string,
  ): Promise<string> {
    const id = randomUUID();
    this.logins.set(id, { state, userId, username, clientType, ip, expiresAt: Date.now() + 60_000 });
    return id;
  }

  async takeLoginState(id: string): Promise<PendingLogin | undefined> {
    const entry = this.logins.get(id);
    this.logins.delete(id);
    if (!entry || entry.expiresAt < Date.now()) return undefined;
    const { state, userId, username, clientType, ip } = entry;
    return { state, userId, username, clientType, ip };
  }

  async checkLoginThrottle(username: string, ip: string): Promise<LoginThrottle> {
    const pair = this.row(pairKey(username, ip));
    const account = this.row(accountKey(username));
    if (pair.blockedUntil > Date.now()) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((pair.blockedUntil - Date.now()) / 1000)),
        delayMs: accountDelay(account.count),
      };
    }
    return { allowed: true, retryAfterSeconds: 0, delayMs: accountDelay(account.count) };
  }

  async recordLoginFailure(username: string, ip: string): Promise<void> {
    const now = Date.now();
    for (const [key, failures] of [
      [pairKey(username, ip), pairBackoff],
      [accountKey(username), accountDelay],
    ] as const) {
      const row = this.row(key);
      row.count += 1;
      row.blockedUntil = key.startsWith('p:') ? now + failures(row.count) : row.blockedUntil;
      row.updatedAt = now;
      this.throttles.set(key, row);
    }
  }

  async clearLoginFailures(username: string, ip: string): Promise<void> {
    this.throttles.delete(pairKey(username, ip));
  }

  async checkRateLimit(key: string, max: number, windowMs: number): Promise<RateLimitResult> {
    const now = Date.now();
    const entry = this.limits.get(key);
    if (!entry || now - entry.windowStart >= windowMs) {
      this.limits.set(key, { count: 1, windowStart: now });
      return { allowed: true, retryAfterSeconds: 0 };
    }
    if (entry.count >= max) {
      return { allowed: false, retryAfterSeconds: Math.ceil((entry.windowStart + windowMs - now) / 1000) };
    }
    entry.count += 1;
    return { allowed: true, retryAfterSeconds: 0 };
  }
}
