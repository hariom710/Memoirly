import { randomUUID } from 'node:crypto';

interface PendingLogin {
  state: string;
  userId?: string;
  username: string;
  expiresAt: number;
}

/** OPAQUE login is a two-round-trip protocol; the server half lives only in memory. */
const pending = new Map<string, PendingLogin>();
const TTL_MS = 60_000;

export function saveServerLoginState(state: string, userId?: string, username = ''): string {
  const id = randomUUID();
  pending.set(id, { state, userId, username, expiresAt: Date.now() + TTL_MS });
  return id;
}

export function takeServerLoginState(
  id: string,
): { state: string; userId?: string; username: string } | undefined {
  const entry = pending.get(id);
  pending.delete(id);
  if (!entry || entry.expiresAt < Date.now()) return undefined;
  return { state: entry.state, userId: entry.userId, username: entry.username };
}
