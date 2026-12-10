import { randomUUID } from 'node:crypto';
import Redis from 'ioredis';
import { loadConfig } from '../config.js';
import {
  accountDelay,
  accountKey,
  pairBackoff,
  pairKey,
  THROTTLE_TTL_MS,
  type LoginThrottle,
  type PendingLogin,
  type RateLimitResult,
  type StateStore,
} from './state-store.js';

const LOGIN_TTL_MS = 60_000;

export interface RedisLike {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, mode: 'PX', ttl: number): Promise<unknown>;
  del(key: string): Promise<unknown>;
  incr(key: string): Promise<number>;
  pexpire(key: string, ttl: number): Promise<unknown>;
  pttl(key: string): Promise<number>;
  /** Atomic GET+DELETE for one-time login states; mocked stores may omit it. */
  eval?(script: string, numKeys: number, key: string): Promise<unknown>;
}

interface ThrottleRow {
  count: number;
  blockedUntil: number;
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
    ip: string,
  ): Promise<string> {
    const id = randomUUID();
    const value = JSON.stringify({
      state,
      userId,
      username,
      clientType,
      ip,
      expiresAt: Date.now() + LOGIN_TTL_MS,
    });
    await this.redis.set(`login:${id}`, value, 'PX', LOGIN_TTL_MS);
    return id;
  }

  async takeLoginState(id: string): Promise<PendingLogin | undefined> {
    const key = `login:${id}`;
    // Atomic GET+DELETE when the client supports Lua; two concurrent finish
    // requests can never both consume the same one-time OPAQUE login state.
    // A mock without eval falls back to a single-threaded get-then-delete.
    const raw = this.redis.eval
      ? await this.redis.eval(
          'local v = redis.call("GET", KEYS[1]); if v then redis.call("DEL", KEYS[1]); end; return v',
          1,
          key,
        ) as string | null
      : await this.redis.get(key);
    if (!this.redis.eval && raw) await this.redis.del(key);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as PendingLogin & { expiresAt: number };
    if (parsed.expiresAt < Date.now()) return undefined;
    const { state, userId, username, clientType, ip } = parsed;
    return { state, userId, username, clientType, ip };
  }

  private async throttleRow(key: string): Promise<ThrottleRow> {
    const raw = await this.redis.get(`throttle:${key}`);
    return raw ? JSON.parse(raw) as ThrottleRow : { count: 0, blockedUntil: 0 };
  }

  async checkLoginThrottle(username: string, ip: string): Promise<LoginThrottle> {
    const pair = await this.throttleRow(pairKey(username, ip));
    const account = await this.throttleRow(accountKey(username));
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
    for (const key of [pairKey(username, ip), accountKey(username)]) {
      const row = await this.throttleRow(key);
      const count = row.count + 1;
      const blockedUntil = key.startsWith('p:') ? now + pairBackoff(count) : row.blockedUntil;
      await this.redis.set(
        `throttle:${key}`,
        JSON.stringify({ count, blockedUntil }),
        'PX',
        THROTTLE_TTL_MS,
      );
    }
  }

  async clearLoginFailures(username: string, ip: string): Promise<void> {
    await this.redis.del(`throttle:${pairKey(username, ip)}`);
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
