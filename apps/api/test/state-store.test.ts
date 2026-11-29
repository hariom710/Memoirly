import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { PostgresStateStore } from '../src/lib/state-store-postgres.js';
import { RedisStateStore, type RedisLike } from '../src/lib/state-store-redis.js';
import { MemoryStateStore, type StateStore } from '../src/lib/state-store.js';

async function exercise(store: StateStore, prefix: string) {
  const loginId = await store.saveLoginState('opaque-state', undefined, `${prefix}user`, 'native');
  const pending = await store.takeLoginState(loginId);
  expect(pending).toMatchObject({ state: 'opaque-state', username: `${prefix}user`, clientType: 'native' });
  expect(await store.takeLoginState(loginId)).toBeUndefined();

  const username = `${prefix}lock`;
  await expect(store.assertNotLocked(username)).resolves.toBeUndefined();
  for (let i = 0; i < 3; i += 1) await store.recordFailure(username);
  await expect(store.assertNotLocked(username)).rejects.toMatchObject({ statusCode: 429 });
  await store.clearFailures(username);
  await expect(store.assertNotLocked(username)).resolves.toBeUndefined();

  const key = `${prefix}-${randomUUID()}`;
  expect(await store.checkRateLimit(key, 2, 60_000)).toMatchObject({ allowed: true });
  expect(await store.checkRateLimit(key, 2, 60_000)).toMatchObject({ allowed: true });
  const third = await store.checkRateLimit(key, 2, 60_000);
  expect(third.allowed).toBe(false);
  expect(third.retryAfterSeconds).toBeGreaterThan(0);
}

describe('StateStore interface', () => {
  it('works with the in-memory default', async () => {
    await exercise(new MemoryStateStore(), 'mem-');
  });

  it('works with the shared Postgres implementation', async () => {
    await exercise(new PostgresStateStore(), `pg-${randomUUID().slice(0, 8)}-`);
  });

  it('works with the Redis implementation', async () => {
    await exercise(new RedisStateStore(new FakeRedis()), `redis-${randomUUID().slice(0, 8)}-`);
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
