import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { PostgresStateStore } from '../src/lib/state-store-postgres.js';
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
});
