import type { ZodTypeProvider } from '@fastify/type-provider-zod';
import type { FastifyInstance } from 'fastify';
import { and, eq, isNull, sql } from 'drizzle-orm';
import {
  errorSchema,
  trackerKindSchema,
  trackerListSchema,
  trackerSchema,
  trackerUpdateSchema,
  trackerUpsertSchema,
} from '@memoirly/shared';
import { fromBase64Url, toBase64Url } from '@memoirly/crypto/encoding';
import { z } from 'zod/v4';
import { db } from '../db/index.js';
import { journalEntries } from '../db/schema.js';
import { HttpError, notFound } from '../errors.js';
import { requireUser } from '../plugins/require-user.js';
import { csrfUnlessBearer } from '../plugins/csrf.js';

function toWire(row: typeof journalEntries.$inferSelect) {
  return {
    id: row.id,
    date: row.entryDate,
    kind: row.kind as z.infer<typeof trackerKindSchema>,
    recordCt: toBase64Url(row.recordCt),
    formatVersion: row.formatVersion,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function expectedVersion(raw: string | string[] | undefined): number {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const parsed = typeof value === 'string' ? Number.parseInt(value.replace(/"/g, ''), 10) : Number.NaN;
  if (!Number.isInteger(parsed) || parsed < 1) throw new HttpError(400, 'A valid If-Match version is required');
  return parsed;
}

/**
 * Generic Phase 3 tracker records. Only the 11 tracker kinds are accepted; the
 * server stores ciphertext plus routing metadata (kind/date/user) and never
 * sees the decrypted tracker value. Identity, ownership and kind are verified.
 */
export async function trackerRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const csrf = (request: Parameters<typeof csrfUnlessBearer>[1], reply: Parameters<typeof csrfUnlessBearer>[2]) =>
    csrfUnlessBearer(app, request, reply);

  r.get(
    '/api/trackers',
    {
      schema: {
        querystring: z.object({ kind: trackerKindSchema }),
        response: { 200: trackerListSchema },
      },
      preHandler: requireUser,
    },
    async (request) => {
      const rows = await db
        .select()
        .from(journalEntries)
        .where(and(
          eq(journalEntries.userId, request.userId!),
          eq(journalEntries.kind, request.query.kind),
          isNull(journalEntries.deletedAt),
        ))
        .orderBy(journalEntries.entryDate);
      return { records: rows.map(toWire) };
    },
  );

  r.post(
    '/api/trackers',
    {
      schema: {
        body: trackerUpsertSchema,
        response: { 200: trackerSchema, 409: errorSchema },
      },
      preHandler: requireUser,
      onRequest: csrf,
    },
    async (request) => {
      const { id, date, kind, recordCt, formatVersion } = request.body;
      const [saved] = await db
        .insert(journalEntries)
        .values({ id, userId: request.userId!, entryDate: date, kind, recordCt: fromBase64Url(recordCt), formatVersion })
        .onConflictDoNothing()
        .returning();
      if (!saved) throw new HttpError(409, 'A record with this id already exists');
      return toWire(saved);
    },
  );

  r.put(
    '/api/trackers/:id',
    {
      schema: {
        params: z.object({ id: z.string().uuid() }),
        body: trackerUpdateSchema,
        response: { 200: trackerSchema, 400: errorSchema, 404: errorSchema, 409: errorSchema },
      },
      preHandler: requireUser,
      onRequest: csrf,
    },
    async (request, reply) => {
      const expected = expectedVersion(request.headers['if-match']);
      const { kind, recordCt, formatVersion } = request.body;
      const [updated] = await db
        .update(journalEntries)
        .set({
          recordCt: fromBase64Url(recordCt),
          formatVersion,
          version: sql`${journalEntries.version} + 1`,
          updatedAt: new Date(),
        })
        .where(and(
          eq(journalEntries.id, request.params.id),
          eq(journalEntries.userId, request.userId!),
          eq(journalEntries.kind, kind), // reject mismatched kind / unrelated records
          eq(journalEntries.version, expected),
          isNull(journalEntries.deletedAt),
        ))
        .returning();
      if (!updated) throw new HttpError(409, 'Conflict: record changed, missing, or kind mismatch');
      void reply.header('ETag', String(updated.version));
      return toWire(updated);
    },
  );

  r.delete(
    '/api/trackers/:id',
    {
      schema: {
        params: z.object({ id: z.string().uuid() }),
        querystring: z.object({ kind: trackerKindSchema }),
        response: { 204: z.null(), 404: errorSchema },
      },
      preHandler: requireUser,
      onRequest: csrf,
    },
    async (request, reply) => {
      const [deleted] = await db
        .delete(journalEntries)
        .where(and(
          eq(journalEntries.id, request.params.id),
          eq(journalEntries.userId, request.userId!),
          eq(journalEntries.kind, request.query.kind), // cannot delete unrelated record kinds
        ))
        .returning({ id: journalEntries.id });
      if (!deleted) throw notFound();
      return reply.code(204).send(null);
    },
  );
}
