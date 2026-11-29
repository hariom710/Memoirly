import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { PostgresStateStore } from '../src/lib/state-store-postgres.js';
import { RedisStateStore, type RedisLike } from '../src/lib/state-store-redis.js';
import { MemoryStateStore, accountDelay, pairBackoff, type StateStore } from '../src/lib/state-store.js';

async function exercise(store: StateStore, prefix: string) {
  const loginId = await store.saveLoginState('opaque-state', undefined, `${prefix}user`, 'native', '10.0.0.1');
  const pending = await store.takeLoginState(loginId);
  expect(pending).toMatchObject({ state: 'opaque-state', username: `${prefix}user`, clientType: 'native', ip: '10.0.0.1' });
  expect(await store.takeLoginState(loginId)).toBeUndefined();

  const username = `${prefix}lock`;
  const attacker = '10.0.0.2';
  expect(await store.checkLoginThrottle(username, attacker)).toMatchObject({ allowed: true });
  for (let i = 0; i < 3; i += 1) await store.recordLoginFailure(username, attacker);
  const blocked = await store.checkLoginThrottle(username, attacker);
  expect(blocked.allowed).toBe(false);
  expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  // A different client IP must still be allowed — no stranger-DoS.
  expect((await store.checkLoginThrottle(username, '10.0.0.3')).allowed).toBe(true);
  await store.clearLoginFailures(username, attacker);
  expect((await store.checkLoginThrottle(username, attacker)).allowed).toBe(true);

  const key = `${prefix}-${randomUUID()}`;
  expect(await store.checkRateLimit(key, 2, 60_000)).toMatchObject({ allowed: true });
  expect(await store.checkRateLimit(key, 2, 60_000)).toMatchObject({ allowed: true });
  const third = await store.checkRateLimit(key, 2, 60_000);
  expect(third.allowed).toBe(false);
  expect(third.retryAfterSeconds).toBeGreaterThan(0);
}

describe('StateStore interface', () => {
  it('uses exponential pair backoff capped at 15 minutes and a small account delay', () => {
    expect([1, 2, 3, 4].map(pairBackoff)).toEqual([1000, 2000, 4000, 8000]);
    expect(pairBackoff(30)).toBe(15 * 60_000);
    expect(accountDelay(20)).toBeLessThanOrEqual(3_000);
  });

  it('works with the in-memory default', async () => {
    await exercise(new MemoryStateStore(), 'mem-');
  });

  it('works with the shared Postgres implementation', async () => {
    await exercise(new PostgresStateStore(), `pg-${randomUUID().slice(0, 8)}-`);
  });

  it('works with the Redis implementation', async () => {
    await exercise(new RedisStateStore(new FakeRedis()), `redis-${randomUUID().slice(0, 8)}-`);
  });

  it('caps 50 concurrent Postgres requests at 10 and resets an expired window', async () => {
    const store = new PostgresStateStore();
    const key = `concurrent-${randomUUID()}`;
    const results = await Promise.all(
      Array.from({ length: 50 }, () => store.checkRateLimit(key, 10, 60_000)),
    );
    expect(results.filter((result) => result.allowed)).toHaveLength(10);

    const shortKey = `short-${randomUUID()}`;
    for (let i = 0; i < 3; i += 1) await store.checkRateLimit(shortKey, 2, 50);
    expect((await store.checkRateLimit(shortKey, 2, 50)).allowed).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect((await store.checkRateLimit(shortKey, 2, 50)).allowed).toBe(true);
  });
});

class FakeRedis implements RedisLike {
  private values = new Map<string, string>();
  private expiries = new Map<string, number>();

  private alive(key: string): boolean {
    const until = this.expiries.get(key);
    if (until !== undefined && until <= Date.now()) {
      this.values.delete(key);
      this.expiries.delete(key);
      return false;
    }
    return this.values.has(key);
  }

  async get(key: string): Promise<string | null> {
    return this.alive(key) ? this.values.get(key)! : null;
  }

  async set(key: string, value: string, _mode: 'PX', ttl: number): Promise<void> {
    this.values.set(key, value);
    this.expiries.set(key, Date.now() + ttl);
  }

  async del(key: string): Promise<void> {
    this.values.delete(key);
    this.expiries.delete(key);
  }

  async incr(key: string): Promise<number> {
    const next = Number(this.alive(key) ? this.values.get(key) : 0) + 1;
    this.values.set(key, String(next));
    return next;
  }

  async pexpire(key: string, ttl: number): Promise<void> {
    this.expiries.set(key, Date.now() + ttl);
  }

  async pttl(key: string): Promise<number> {
    return Math.max(0, (this.expiries.get(key) ?? Date.now()) - Date.now());
  }
}
