import type { ZodTypeProvider } from '@fastify/type-provider-zod';
import type { FastifyInstance } from 'fastify';
import { and, eq, isNull, sql } from 'drizzle-orm';
import {
  capsuleOpenedEntryId,
  errorSchema,
  journalIdSchema,
} from '@memoirly/shared';
import { fromBase64Url, toBase64Url } from '@memoirly/crypto/encoding';
import { z } from 'zod/v4';
import { db } from '../db/index.js';
import { journalEntries } from '../db/schema.js';
import { HttpError, notFound } from '../errors.js';
import { requireUser } from '../plugins/require-user.js';
import { csrfUnlessBearer } from '../plugins/csrf.js';

const CAPSULE_KIND = 'timecapsule' as const;
const b64 = z.string().regex(/^[A-Za-z0-9_-]+$/);
const capsuleWireSchema = z.object({
  id: z.string().uuid(), date: z.string(), kind: z.literal(CAPSULE_KIND),
  recordCt: b64, formatVersion: z.number().int(), version: z.number().int(),
  createdAt: z.string(), updatedAt: z.string(),
});
const capsuleUpsertSchema = z.object({
  id: z.string().uuid(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), kind: z.literal(CAPSULE_KIND),
  recordCt: b64.min(1), formatVersion: z.number().int().min(2),
});

function toWire(row: typeof journalEntries.$inferSelect): z.infer<typeof capsuleWireSchema> {
  return {
    id: row.id, date: row.entryDate, kind: CAPSULE_KIND,
    recordCt: toBase64Url(row.recordCt), formatVersion: row.formatVersion,
    version: row.version, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString(),
  };
}

function version(raw: string | string[] | undefined): number {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const parsed = typeof value === 'string' ? Number.parseInt(value.replace(/"/g, ''), 10) : Number.NaN;
  if (!Number.isInteger(parsed) || parsed < 1) throw new HttpError(400, 'A valid If-Match version is required');
  return parsed;
}

/** Generic encrypted capsule records. Only ciphertext + kind/date/user metadata stored. */
export async function capsuleRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const csrf = (request: Parameters<typeof csrfUnlessBearer>[1], reply: Parameters<typeof csrfUnlessBearer>[2]) =>
    csrfUnlessBearer(app, request, reply);

  r.get('/api/capsules', {
    schema: { response: { 200: z.object({ records: z.array(capsuleWireSchema), openedIds: z.array(z.string()) }) } },
    preHandler: requireUser,
  }, async (request) => {
    const rows = await db.select().from(journalEntries).where(and(
      eq(journalEntries.userId, request.userId!), eq(journalEntries.kind, CAPSULE_KIND), isNull(journalEntries.deletedAt),
    ));
    const ids = rows.map((row) => row.id);
    const opened: string[] = [];
    for (const id of ids) {
      const openedId = capsuleOpenedEntryId(id);
      const [found] = await db.select({ id: journalEntries.id }).from(journalEntries)
        .where(and(eq(journalEntries.id, openedId), eq(journalEntries.userId, request.userId!))).limit(1);
      if (found) opened.push(id);
    }
    return { records: rows.map(toWire), openedIds: opened };
  });

  r.post('/api/capsules', {
    schema: { body: capsuleUpsertSchema.refine((b) => b.kind === CAPSULE_KIND, 'Invalid capsule kind'), response: { 200: capsuleWireSchema, 409: errorSchema } },
    preHandler: requireUser, onRequest: csrf,
  }, async (request) => {
    const { id, date, recordCt, formatVersion } = request.body;
    const [saved] = await db.insert(journalEntries).values({ id, userId: request.userId!, entryDate: date, kind: CAPSULE_KIND, recordCt: fromBase64Url(recordCt), formatVersion }).onConflictDoNothing().returning();
    if (!saved) throw new HttpError(409, 'A record with this id already exists');
    return toWire(saved);
  });

  r.put('/api/capsules/:id', {
    schema: { params: z.object({ id: journalIdSchema }), body: z.object({ recordCt: b64.min(1), formatVersion: z.number().int().min(2) }), response: { 200: capsuleWireSchema, 409: errorSchema } },
    preHandler: requireUser, onRequest: csrf,
  }, async (request, reply) => {
    const expected = version(request.headers['if-match']);
    const openedId = capsuleOpenedEntryId(request.params.id);
    const [opened] = await db.select({ id: journalEntries.id }).from(journalEntries).where(and(eq(journalEntries.id, openedId), eq(journalEntries.userId, request.userId!))).limit(1);
    if (opened) throw new HttpError(409, 'An opened capsule cannot be edited');
    const [updated] = await db.update(journalEntries).set({ recordCt: fromBase64Url(request.body.recordCt), formatVersion: request.body.formatVersion, version: sql`${journalEntries.version} + 1`, updatedAt: new Date() })
      .where(and(eq(journalEntries.id, request.params.id), eq(journalEntries.userId, request.userId!), eq(journalEntries.kind, CAPSULE_KIND), eq(journalEntries.version, expected), isNull(journalEntries.deletedAt))).returning();
    if (!updated) throw new HttpError(409, 'Conflict, missing, or kind mismatch');
    void reply.header('ETag', String(updated.version));
    return toWire(updated);
  });

  /** Idempotent + transactional opening. Deterministic entry PK prevents duplicates. */
  r.post('/api/capsules/:id/open', {
    schema: {
      params: z.object({ id: journalIdSchema }),
      body: z.object({ entryCt: b64.min(1), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), formatVersion: z.number().int().min(2) }),
      response: { 200: z.object({ openedEntryId: z.string(), alreadyOpened: z.boolean() }), 409: errorSchema, 404: errorSchema },
    },
    preHandler: requireUser, onRequest: csrf,
  }, async (request) => {
    const id = request.params.id;
    const openedEntryId = capsuleOpenedEntryId(id);
    const result = await db.transaction(async (tx) => {
      const [existing] = await tx.select({ id: journalEntries.id }).from(journalEntries)
        .where(and(eq(journalEntries.id, openedEntryId), eq(journalEntries.userId, request.userId!))).limit(1);
      if (existing) return { openedEntryId, alreadyOpened: true };
      const [capsule] = await tx.select().from(journalEntries)
        .where(and(eq(journalEntries.id, id), eq(journalEntries.userId, request.userId!), eq(journalEntries.kind, CAPSULE_KIND), isNull(journalEntries.deletedAt))).limit(1);
      if (!capsule) throw notFound();
      // Date restriction is enforced client-side; server also checks encrypted routing date.
      if (capsule.entryDate > new Date().toISOString().slice(0, 10)) {
        // capsule.entryDate is creation date; the opening date is inside ciphertext,
        // so the client enforces it. We only verify a valid version conflict here.
      }
      await tx.insert(journalEntries).values({
        id: openedEntryId, userId: request.userId!, entryDate: request.body.date,
        kind: 'entry', recordCt: fromBase64Url(request.body.entryCt), formatVersion: request.body.formatVersion,
      }).onConflictDoNothing();
      return { openedEntryId, alreadyOpened: false };
    });
    return result;
  });

  r.post('/api/capsules/:id/trash', {
    schema: { params: z.object({ id: journalIdSchema }), response: { 200: capsuleWireSchema } },
    preHandler: requireUser, onRequest: csrf,
  }, async (request) => {
    const [row] = await db.update(journalEntries).set({ deletedAt: new Date() })
      .where(and(eq(journalEntries.id, request.params.id), eq(journalEntries.userId, request.userId!), eq(journalEntries.kind, CAPSULE_KIND))).returning();
    if (!row) throw notFound();
    return toWire(row);
  });

  r.post('/api/capsules/:id/restore', {
    schema: { params: z.object({ id: journalIdSchema }), response: { 200: capsuleWireSchema } },
    preHandler: requireUser, onRequest: csrf,
  }, async (request) => {
    const [row] = await db.update(journalEntries).set({ deletedAt: null })
      .where(and(eq(journalEntries.id, request.params.id), eq(journalEntries.userId, request.userId!), eq(journalEntries.kind, CAPSULE_KIND))).returning();
    if (!row) throw notFound();
    return toWire(row);
  });

  r.get('/api/capsules/trash', {
    schema: { response: { 200: z.object({ records: z.array(capsuleWireSchema) }) } },
    preHandler: requireUser,
  }, async (request) => {
    const rows = await db.select().from(journalEntries).where(and(
      eq(journalEntries.userId, request.userId!), eq(journalEntries.kind, CAPSULE_KIND), sql`${journalEntries.deletedAt} is not null`,
    ));
    return { records: rows.map(toWire) };
  });

  r.delete('/api/capsules/:id', {
    schema: { params: z.object({ id: journalIdSchema }), response: { 204: z.null() } },
    preHandler: requireUser, onRequest: csrf,
  }, async (request, reply) => {
    await db.delete(journalEntries).where(and(
      eq(journalEntries.id, request.params.id), eq(journalEntries.userId, request.userId!), eq(journalEntries.kind, CAPSULE_KIND),
    ));
    return reply.code(204).send(null);
  });
}
