import { randomUUID } from 'node:crypto';
import { and, eq, gt, sql } from 'drizzle-orm';
import { db } from '../db/index.js';
import { authLockouts, authLoginStates, authRateLimits } from '../db/schema.js';
import { HttpError } from '../errors.js';
import type { PendingLogin, RateLimitResult, StateStore } from './state-store.js';

const LOGIN_TTL_MS = 60_000;
const MAX_FAILURES = 3;
const BASE_DELAY_MS = 30_000;
const MAX_DELAY_MS = 300_000;

/** Shared state for multi-instance deployments. */
export class PostgresStateStore implements StateStore {
  async saveLoginState(
    state: string,
    userId: string | undefined,
    username: string,
    clientType: 'web' | 'native',
  ): Promise<string> {
    const id = randomUUID();
    await db.insert(authLoginStates).values({
      id,
      state,
      userId,
      username,
      clientType,
      expiresAt: new Date(Date.now() + LOGIN_TTL_MS),
    });
    return id;
  }

  async takeLoginState(id: string): Promise<PendingLogin | undefined> {
    const [row] = await db
      .delete(authLoginStates)
      .where(eq(authLoginStates.id, id))
      .returning();
    if (!row || row.expiresAt < new Date()) return undefined;
    return {
      state: row.state,
      userId: row.userId ?? undefined,
      username: row.username,
      clientType: row.clientType === 'native' ? 'native' : 'web',
    };
  }

  async assertNotLocked(username: string): Promise<void> {
    const [row] = await db.select().from(authLockouts).where(eq(authLockouts.username, username)).limit(1);
    if (row?.lockedUntil && row.lockedUntil > new Date()) {
      throw new HttpError(429, 'Too many failed logins — try again later');
    }
  }

  async recordFailure(username: string): Promise<void> {
    const count = sql`${authLockouts.count} + 1`;
    const lockedUntil = sql`(case when ${authLockouts.count} + 1 >= ${MAX_FAILURES}
      then now() + least(${MAX_DELAY_MS / 1000}, ${BASE_DELAY_MS / 1000} *
        power(2, greatest(0, ${authLockouts.count} + 1 - ${MAX_FAILURES}))) * interval '1 second'
      else ${authLockouts.lockedUntil} end)`;
    await db
      .insert(authLockouts)
      .values({ username, count: 1 })
      .onConflictDoUpdate({ target: authLockouts.username, set: { count, lockedUntil } });
  }

  async clearFailures(username: string): Promise<void> {
    await db.delete(authLockouts).where(eq(authLockouts.username, username));
  }

  async checkRateLimit(key: string, max: number, windowMs: number): Promise<RateLimitResult> {
    const now = Date.now();
    const [row] = await db.select().from(authRateLimits).where(eq(authRateLimits.key, key)).limit(1);
    if (!row || now - row.windowStart.getTime() >= windowMs) {
      await db
        .insert(authRateLimits)
        .values({ key, count: 1, windowStart: new Date(now) })
        .onConflictDoUpdate({
          target: authRateLimits.key,
          set: { count: 1, windowStart: new Date(now) },
        });
      return { allowed: true, retryAfterSeconds: 0 };
    }
    if (row.count >= max) {
      return {
        allowed: false,
        retryAfterSeconds: Math.ceil((row.windowStart.getTime() + windowMs - now) / 1000),
      };
    }
    await db
      .update(authRateLimits)
      .set({ count: sql`${authRateLimits.count} + 1` })
      .where(and(eq(authRateLimits.key, key), gt(authRateLimits.windowStart, new Date(now - windowMs))));
    return { allowed: true, retryAfterSeconds: 0 };
  }
}
