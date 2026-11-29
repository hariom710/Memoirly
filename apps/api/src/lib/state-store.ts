import { randomUUID } from 'node:crypto';
import { HttpError } from '../errors.js';

export interface PendingLogin {
  state: string;
  userId?: string;
  username: string;
  clientType: 'web' | 'native';
}

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

/** Ephemeral auth state. Multiple API instances must use a shared implementation. */
export interface StateStore {
  saveLoginState(
    state: string,
    userId: string | undefined,
    username: string,
    clientType: 'web' | 'native',
  ): Promise<string>;
  takeLoginState(id: string): Promise<PendingLogin | undefined>;
  assertNotLocked(username: string): Promise<void>;
  recordFailure(username: string): Promise<void>;
  clearFailures(username: string): Promise<void>;
  checkRateLimit(key: string, max: number, windowMs: number): Promise<RateLimitResult>;
}

const LOGIN_TTL_MS = 60_000;
const MAX_FAILURES = 3;
const BASE_DELAY_MS = 30_000;
const MAX_DELAY_MS = 300_000;

export class MemoryStateStore implements StateStore {
  private logins = new Map<string, PendingLogin & { expiresAt: number }>();
  private lockouts = new Map<string, { count: number; lockedUntil: number }>();
  private limits = new Map<string, { count: number; windowStart: number }>();

  async saveLoginState(
    state: string,
    userId: string | undefined,
    username: string,
    clientType: 'web' | 'native',
  ): Promise<string> {
    const id = randomUUID();
    this.logins.set(id, { state, userId, username, clientType, expiresAt: Date.now() + LOGIN_TTL_MS });
    return id;
  }

  async takeLoginState(id: string): Promise<PendingLogin | undefined> {
    const entry = this.logins.get(id);
    this.logins.delete(id);
    if (!entry || entry.expiresAt < Date.now()) return undefined;
    const { state, userId, username, clientType } = entry;
    return { state, userId, username, clientType };
  }

  async assertNotLocked(username: string): Promise<void> {
    const entry = this.lockouts.get(username);
    if (entry && entry.lockedUntil > Date.now()) {
      throw new HttpError(429, 'Too many failed logins — try again later');
    }
  }

  async recordFailure(username: string): Promise<void> {
    const entry = this.lockouts.get(username) ?? { count: 0, lockedUntil: 0 };
    entry.count += 1;
    if (entry.count >= MAX_FAILURES) {
      const delay = Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** (entry.count - MAX_FAILURES));
      entry.lockedUntil = Date.now() + delay;
    }
    this.lockouts.set(username, entry);
  }

  async clearFailures(username: string): Promise<void> {
    this.lockouts.delete(username);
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
