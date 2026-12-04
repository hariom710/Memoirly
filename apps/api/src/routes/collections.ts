import type { ZodTypeProvider } from '@fastify/type-provider-zod';
import type { FastifyInstance } from 'fastify';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { errorSchema, journalIdSchema } from '@memoirly/shared';
import { fromBase64Url, toBase64Url } from '@memoirly/crypto/encoding';
import { z } from 'zod/v4';
import { db } from '../db/index.js';
import { journalEntries } from '../db/schema.js';
import { HttpError, notFound } from '../errors.js';
import { requireUser } from '../plugins/require-user.js';
import { csrfUnlessBearer } from '../plugins/csrf.js';

const KIND = 'collection' as const;
const b64 = z.string().regex(/^[A-Za-z0-9_-]+$/);
const wire = z.object({
  id: z.string().uuid(), date: z.string(), kind: z.literal(KIND), recordCt: b64,
  formatVersion: z.number().int(), version: z.number().int(), createdAt: z.string(), updatedAt: z.string(),
});
const upsert = z.object({
  id: z.string().uuid(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), kind: z.literal(KIND),
  recordCt: b64.min(1), formatVersion: z.number().int().min(2),
});
function toWire(row: typeof journalEntries.$inferSelect): z.infer<typeof wire> {
  return { id: row.id, date: row.entryDate, kind: KIND, recordCt: toBase64Url(row.recordCt), formatVersion: row.formatVersion, version: row.version, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() };
}
function ver(raw: string | string[] | undefined): number {
  const v = Array.isArray(raw) ? raw[0] : raw;
  const n = typeof v === 'string' ? Number.parseInt(v.replace(/"/g, ''), 10) : Number.NaN;
  if (!Number.isInteger(n) || n < 1) throw new HttpError(400, 'A valid If-Match version is required');
  return n;
}

/** Generic encrypted collections. Membership lives only inside client-encrypted value. */
export async function collectionRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const csrf = (request: Parameters<typeof csrfUnlessBearer>[1], reply: Parameters<typeof csrfUnlessBearer>[2]) => csrfUnlessBearer(app, request, reply);

  r.get('/api/collections', {
    schema: { response: { 200: z.object({ records: z.array(wire) }) } }, preHandler: requireUser,
  }, async (request) => {
    const rows = await db.select().from(journalEntries).where(and(eq(journalEntries.userId, request.userId!), eq(journalEntries.kind, KIND), isNull(journalEntries.deletedAt)));
    return { records: rows.map(toWire) };
  });

  r.post('/api/collections', {
    schema: { body: upsert, response: { 200: wire, 409: errorSchema } }, preHandler: requireUser, onRequest: csrf,
  }, async (request) => {
    const { id, date, recordCt, formatVersion } = request.body;
    const [saved] = await db.insert(journalEntries).values({ id, userId: request.userId!, entryDate: date, kind: KIND, recordCt: fromBase64Url(recordCt), formatVersion }).onConflictDoNothing().returning();
    if (!saved) throw new HttpError(409, 'A record with this id already exists');
    return toWire(saved);
  });

  r.put('/api/collections/:id', {
    schema: { params: z.object({ id: journalIdSchema }), body: z.object({ recordCt: b64.min(1), formatVersion: z.number().int().min(2) }), response: { 200: wire, 409: errorSchema } }, preHandler: requireUser, onRequest: csrf,
  }, async (request, reply) => {
    const [updated] = await db.update(journalEntries).set({ recordCt: fromBase64Url(request.body.recordCt), formatVersion: request.body.formatVersion, version: sql`${journalEntries.version} + 1`, updatedAt: new Date() })
      .where(and(eq(journalEntries.id, request.params.id), eq(journalEntries.userId, request.userId!), eq(journalEntries.kind, KIND), eq(journalEntries.version, ver(request.headers['if-match'])), isNull(journalEntries.deletedAt))).returning();
    if (!updated) throw new HttpError(409, 'Conflict, missing, or kind mismatch');
    void reply.header('ETag', String(updated.version));
    return toWire(updated);
  });

  r.post('/api/collections/:id/trash', {
    schema: { params: z.object({ id: journalIdSchema }), response: { 200: wire } }, preHandler: requireUser, onRequest: csrf,
  }, async (request) => {
    const [row] = await db.update(journalEntries).set({ deletedAt: new Date() }).where(and(eq(journalEntries.id, request.params.id), eq(journalEntries.userId, request.userId!), eq(journalEntries.kind, KIND))).returning();
    if (!row) throw notFound();
    return toWire(row);
  });

  r.post('/api/collections/:id/restore', {
    schema: { params: z.object({ id: journalIdSchema }), response: { 200: wire } }, preHandler: requireUser, onRequest: csrf,
  }, async (request) => {
    const [row] = await db.update(journalEntries).set({ deletedAt: null }).where(and(eq(journalEntries.id, request.params.id), eq(journalEntries.userId, request.userId!), eq(journalEntries.kind, KIND))).returning();
    if (!row) throw notFound();
    return toWire(row);
  });

  r.get('/api/collections/trash', {
    schema: { response: { 200: z.object({ records: z.array(wire) }) } }, preHandler: requireUser,
  }, async (request) => {
    const rows = await db.select().from(journalEntries).where(and(eq(journalEntries.userId, request.userId!), eq(journalEntries.kind, KIND), sql`${journalEntries.deletedAt} is not null`));
    return { records: rows.map(toWire) };
  });

  r.delete('/api/collections/:id', {
    schema: { params: z.object({ id: journalIdSchema }), response: { 204: z.null() } }, preHandler: requireUser, onRequest: csrf,
  }, async (request, reply) => {
    await db.delete(journalEntries).where(and(eq(journalEntries.id, request.params.id), eq(journalEntries.userId, request.userId!), eq(journalEntries.kind, KIND)));
    return reply.code(204).send(null);
  });
}
