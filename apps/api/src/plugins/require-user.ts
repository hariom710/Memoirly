import { and, eq, gt } from 'drizzle-orm';
import type { FastifyRequest } from 'fastify';
import { db } from '../db/index.js';
import { sessions } from '../db/schema.js';
import { unauthorized } from '../errors.js';
import { hashSessionId } from '../lib/session.js';

declare module 'fastify' {
  interface FastifyRequest {
    userId?: string;
  }
}

export async function requireUser(request: FastifyRequest): Promise<void> {
  const sid = request.cookies.sid;
  if (!sid) throw unauthorized();

  const [session] = await db
    .select({ userId: sessions.userId })
    .from(sessions)
    .where(and(eq(sessions.idHash, hashSessionId(sid)), gt(sessions.expiresAt, new Date())))
    .limit(1);

  if (!session) throw unauthorized();
  request.userId = session.userId;
}
