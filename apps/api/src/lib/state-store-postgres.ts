import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { db } from '../db/index.js';
import {
  authLoginThrottles,
  authLoginStates,
  authRateLimits,
} from '../db/schema.js';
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

/** Shared state for multi-instance deployments. */
export class PostgresStateStore implements StateStore {
  async saveLoginState(
    state: string,
    userId: string | undefined,
    username: string,
    clientType: 'web' | 'native',
    ip: string,
  ): Promise<string> {
    const id = randomUUID();
    await db.insert(authLoginStates).values({
      id,
      state,
      userId,
      username,
      clientType,
      ip,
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
      ip: row.ip,
    };
  }

  private async throttleRow(key: string) {
    const [row] = await db
      .select()
      .from(authLoginThrottles)
      .where(eq(authLoginThrottles.key, key))
      .limit(1);
    if (!row || Date.now() - row.updatedAt.getTime() > THROTTLE_TTL_MS) return { count: 0, blockedUntil: 0 };
    return { count: row.count, blockedUntil: row.blockedUntil?.getTime() ?? 0 };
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
      const blockedUntil = key.startsWith('p:') ? new Date(now + pairBackoff(count)) : null;
      await db
        .insert(authLoginThrottles)
        .values({ key, count, blockedUntil, updatedAt: new Date(now) })
        .onConflictDoUpdate({
          target: authLoginThrottles.key,
          set: { count, blockedUntil, updatedAt: new Date(now) },
        });
    }
  }

  async clearLoginFailures(username: string, ip: string): Promise<void> {
    await db.delete(authLoginThrottles).where(eq(authLoginThrottles.key, pairKey(username, ip)));
  }

  /** One atomic upsert: no select-then-update race under concurrent requests. */
  async checkRateLimit(key: string, max: number, windowMs: number): Promise<RateLimitResult> {
    const now = Date.now();
    const [row] = await db
      .insert(authRateLimits)
      .values({ key, count: 1, windowStart: new Date(now) })
      .onConflictDoUpdate({
        target: authRateLimits.key,
        set: {
          count: sql`case
            when ${authRateLimits.windowStart} <= now() - (${windowMs}::float8 / 1000) * interval '1 second'
            then 1 else ${authRateLimits.count} + 1 end`,
          windowStart: sql`case
            when ${authRateLimits.windowStart} <= now() - (${windowMs}::float8 / 1000) * interval '1 second'
            then now() else ${authRateLimits.windowStart} end`,
        },
      })
      .returning({ count: authRateLimits.count, windowStart: authRateLimits.windowStart });
    if (!row) return { allowed: true, retryAfterSeconds: 0 };
    const elapsed = now - row.windowStart.getTime();
    if (row.count > max) {
      return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((windowMs - elapsed) / 1000)) };
    }
    return { allowed: true, retryAfterSeconds: 0 };
  }
}
