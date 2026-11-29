import { randomUUID } from 'node:crypto';
import Redis from 'ioredis';
import { loadConfig } from '../config.js';
import { HttpError } from '../errors.js';
import type { PendingLogin, RateLimitResult, StateStore } from './state-store.js';

const LOGIN_TTL_MS = 60_000;
const LOCK_TTL_MS = 5 * 60_000;
const MAX_FAILURES = 3;
const BASE_DELAY_MS = 30_000;
const MAX_DELAY_MS = 300_000;

export interface RedisLike {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, mode: 'PX', ttl: number): Promise<unknown>;
  del(key: string): Promise<unknown>;
  incr(key: string): Promise<number>;
  pexpire(key: string, ttl: number): Promise<unknown>;
  pttl(key: string): Promise<number>;
}

/** Shared state for multi-instance deployments that already run Redis. */
export class RedisStateStore implements StateStore {
  private readonly redis: RedisLike;

  constructor(client?: RedisLike) {
    this.redis = client ?? new Redis(loadConfig().redisUrl, { lazyConnect: false, maxRetriesPerRequest: 2 });
  }

  async saveLoginState(
    state: string,
    userId: string | undefined,
    username: string,
    clientType: 'web' | 'native',
  ): Promise<string> {
    const id = randomUUID();
    const value = JSON.stringify({
      state,
      userId,
      username,
      clientType,
      expiresAt: Date.now() + LOGIN_TTL_MS,
    });
    await this.redis.set(`login:${id}`, value, 'PX', LOGIN_TTL_MS);
    return id;
  }

  async takeLoginState(id: string): Promise<PendingLogin | undefined> {
    const raw = await this.redis.get(`login:${id}`);
    await this.redis.del(`login:${id}`);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as PendingLogin & { expiresAt: number };
    if (parsed.expiresAt < Date.now()) return undefined;
    return {
      state: parsed.state,
      userId: parsed.userId,
      username: parsed.username,
      clientType: parsed.clientType,
    };
  }

  private async lockout(username: string): Promise<{ count: number; lockedUntil: number }> {
    const raw = await this.redis.get(`lock:${username}`);
    return raw
      ? JSON.parse(raw) as { count: number; lockedUntil: number }
      : { count: 0, lockedUntil: 0 };
  }

  async assertNotLocked(username: string): Promise<void> {
    const state = await this.lockout(username);
    if (state.lockedUntil > Date.now()) {
      throw new HttpError(429, 'Too many failed logins — try again later');
    }
  }

  async recordFailure(username: string): Promise<void> {
    const state = await this.lockout(username);
    state.count += 1;
    if (state.count >= MAX_FAILURES) {
      const delay = Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** (state.count - MAX_FAILURES));
      state.lockedUntil = Date.now() + delay;
    }
    await this.redis.set(`lock:${username}`, JSON.stringify(state), 'PX', LOCK_TTL_MS);
  }

  async clearFailures(username: string): Promise<void> {
    await this.redis.del(`lock:${username}`);
  }

  async checkRateLimit(key: string, max: number, windowMs: number): Promise<RateLimitResult> {
    const redisKey = `rate:${key}`;
    const count = await this.redis.incr(redisKey);
    if (count === 1) await this.redis.pexpire(redisKey, windowMs);
    if (count > max) {
      const ttl = await this.redis.pttl(redisKey);
      return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil(ttl / 1000)) };
    }
    return { allowed: true, retryAfterSeconds: 0 };
  }
}
