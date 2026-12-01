import type { ZodTypeProvider } from '@fastify/type-provider-zod';
import type { FastifyInstance } from 'fastify';
import { and, asc, eq, gte, isNull, lte, sql } from 'drizzle-orm';
import {
  dateSchema,
  errorSchema,
  journalEntryListSchema,
  journalEntrySchema,
  journalEntryUpdateSchema,
  journalEntryUpsertSchema,
  journalIdSchema,
  journalRevisionListSchema,
  journalRevisionSchema,
  journalRevisionUpsertSchema,
  journalTemplateListSchema,
  journalTemplateSchema,
  journalTemplateUpsertSchema,
  okSchema,
} from '@memoirly/shared';
import { fromBase64Url, toBase64Url } from '@memoirly/crypto/encoding';
import { z } from 'zod/v4';
import { db } from '../db/index.js';
import { journalEntries, journalRevisions, journalTemplates } from '../db/schema.js';
import { HttpError, notFound } from '../errors.js';
import { requireUser } from '../plugins/require-user.js';
import { csrfUnlessBearer } from '../plugins/csrf.js';

function toWire(entry: typeof journalEntries.$inferSelect) {
  return {
    id: entry.id,
    date: entry.entryDate,
    kind: entry.kind as 'entry' | 'draft',
    recordCt: toBase64Url(entry.recordCt),
    formatVersion: entry.formatVersion,
    version: entry.version,
    createdAt: entry.createdAt.toISOString(),
    updatedAt: entry.updatedAt.toISOString(),
    deletedAt: entry.deletedAt ? entry.deletedAt.toISOString() : null,
  };
}

function toRevisionWire(revision: typeof journalRevisions.$inferSelect) {
  return {
    id: revision.id,
    entryId: revision.entryId,
    recordCt: toBase64Url(revision.recordCt),
    formatVersion: revision.formatVersion,
    savedAt: revision.savedAt.toISOString(),
  };
}

/** If-Match is mandatory on writes so a stale client cannot overwrite newer content. */
function expectedVersion(raw: string | string[] | undefined): number {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const parsed = typeof value === 'string' ? Number.parseInt(value.replace(/"/g, ''), 10) : Number.NaN;
  if (!Number.isInteger(parsed) || parsed < 1) throw new HttpError(400, 'A valid If-Match version is required');
  return parsed;
}

export async function journalRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const csrf = (request: Parameters<typeof csrfUnlessBearer>[1], reply: Parameters<typeof csrfUnlessBearer>[2]) =>
    csrfUnlessBearer(app, request, reply);

  r.get(
    '/api/journal/entries',
    {
      schema: {
        querystring: z.object({
          from: dateSchema.optional(),
          to: dateSchema.optional(),
          includeTrash: z.coerce.boolean().optional().default(false),
          includeDrafts: z.coerce.boolean().optional().default(false),
        }),
        response: { 200: journalEntryListSchema },
      },
      preHandler: requireUser,
    },
    async (request) => {
      const { from, to, includeTrash, includeDrafts } = request.query;
      const conditions = [eq(journalEntries.userId, request.userId!)];
      if (from) conditions.push(gte(journalEntries.entryDate, from));
      if (to) conditions.push(lte(journalEntries.entryDate, to));
      if (!includeTrash) conditions.push(isNull(journalEntries.deletedAt));
      if (!includeDrafts) conditions.push(eq(journalEntries.kind, 'entry'));
      const rows = await db
        .select()
        .from(journalEntries)
        .where(and(...conditions))
        .orderBy(asc(journalEntries.entryDate), asc(journalEntries.createdAt));
      return { entries: rows.map(toWire) };
    },
  );

  r.get(
    '/api/journal/entries/:id',
    {
      schema: {
        params: z.object({ id: journalIdSchema }),
        response: { 200: journalEntrySchema, 404: errorSchema },
      },
      preHandler: requireUser,
    },
    async (request) => {
      const [row] = await db
        .select()
        .from(journalEntries)
        .where(and(eq(journalEntries.id, request.params.id), eq(journalEntries.userId, request.userId!)))
        .limit(1);
      if (!row) throw notFound();
      return toWire(row);
    },
  );

  r.post(
    '/api/journal/entries',
    {
      schema: {
        body: journalEntryUpsertSchema,
        response: { 200: journalEntrySchema, 409: errorSchema },
      },
      preHandler: requireUser,
      onRequest: csrf,
    },
    async (request) => {
      const { id, date, kind, recordCt, formatVersion } = request.body;
      const [saved] = await db
        .insert(journalEntries)
        .values({
          id,
          userId: request.userId!,
          entryDate: date,
          kind,
          recordCt: fromBase64Url(recordCt),
          formatVersion,
        })
        .onConflictDoNothing()
        .returning();
      if (!saved) throw new HttpError(409, 'A record with this id already exists');
      return toWire(saved);
    },
  );

  r.put(
    '/api/journal/entries/:id',
    {
      schema: {
        params: z.object({ id: journalIdSchema }),
        body: journalEntryUpdateSchema,
        response: { 200: journalEntrySchema, 400: errorSchema, 404: errorSchema, 409: errorSchema },
      },
      preHandler: requireUser,
      onRequest: csrf,
    },
    async (request, reply) => {
      const expected = expectedVersion(request.headers['if-match']);
      const { recordCt, formatVersion } = request.body;
      const [updated] = await db
        .update(journalEntries)
        .set({
          recordCt: fromBase64Url(recordCt),
          formatVersion,
          version: sql`${journalEntries.version} + 1`,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(journalEntries.id, request.params.id),
            eq(journalEntries.userId, request.userId!),
            eq(journalEntries.version, expected),
          ),
        )
        .returning();
      if (!updated) {
        const [existing] = await db
          .select({ id: journalEntries.id })
          .from(journalEntries)
          .where(and(eq(journalEntries.id, request.params.id), eq(journalEntries.userId, request.userId!)))
          .limit(1);
        if (!existing) throw notFound();
        throw new HttpError(409, 'Entry changed since it was loaded');
      }
      void reply.header('ETag', String(updated.version));
      return toWire(updated);
    },
  );

  const changeTrashState = async (id: string, userId: string, rawIfMatch: string | string[] | undefined, deletedAt: Date | null) => {
    const expected = expectedVersion(rawIfMatch);
    const [updated] = await db
      .update(journalEntries)
      .set({ deletedAt, version: sql`${journalEntries.version} + 1`, updatedAt: new Date() })
      .where(
        and(
          eq(journalEntries.id, id),
          eq(journalEntries.userId, userId),
          eq(journalEntries.version, expected),
        ),
      )
      .returning();
    if (!updated) {
      const [existing] = await db
        .select({ id: journalEntries.id })
        .from(journalEntries)
        .where(and(eq(journalEntries.id, id), eq(journalEntries.userId, userId)))
        .limit(1);
      if (!existing) throw notFound();
      throw new HttpError(409, 'Entry changed since it was loaded');
    }
  };

  r.post(
    '/api/journal/entries/:id/trash',
    {
      schema: {
        params: z.object({ id: journalIdSchema }),
        response: { 200: okSchema, 400: errorSchema, 404: errorSchema, 409: errorSchema },
      },
      preHandler: requireUser,
      onRequest: csrf,
    },
    async (request) => {
      await changeTrashState(request.params.id, request.userId!, request.headers['if-match'], new Date());
      return { ok: true as const };
    },
  );

  r.post(
    '/api/journal/entries/:id/restore',
    {
      schema: {
        params: z.object({ id: journalIdSchema }),
        response: { 200: okSchema, 400: errorSchema, 404: errorSchema, 409: errorSchema },
      },
      preHandler: requireUser,
      onRequest: csrf,
    },
    async (request) => {
      await changeTrashState(request.params.id, request.userId!, request.headers['if-match'], null);
      return { ok: true as const };
    },
  );

  r.delete(
    '/api/journal/entries/:id',
    {
      schema: {
        params: z.object({ id: journalIdSchema }),
        response: { 204: z.null(), 404: errorSchema },
      },
      preHandler: requireUser,
      onRequest: csrf,
    },
    async (request, reply) => {
      const rows = await db
        .delete(journalEntries)
        .where(and(eq(journalEntries.id, request.params.id), eq(journalEntries.userId, request.userId!)))
        .returning({ id: journalEntries.id });
      if (!rows.length) throw notFound();
      return reply.code(204).send(null);
    },
  );

  r.get(
    '/api/journal/entries/:id/revisions',
    {
      schema: {
        params: z.object({ id: journalIdSchema }),
        response: { 200: journalRevisionListSchema, 404: errorSchema },
      },
      preHandler: requireUser,
    },
    async (request) => {
      const [entry] = await db
        .select({ id: journalEntries.id })
        .from(journalEntries)
        .where(and(eq(journalEntries.id, request.params.id), eq(journalEntries.userId, request.userId!)))
        .limit(1);
      if (!entry) throw notFound();
      const rows = await db
        .select()
        .from(journalRevisions)
        .where(and(eq(journalRevisions.entryId, request.params.id), eq(journalRevisions.userId, request.userId!)))
        .orderBy(asc(journalRevisions.savedAt));
      return { revisions: rows.map(toRevisionWire) };
    },
  );

  r.post(
    '/api/journal/entries/:id/revisions',
    {
      schema: {
        params: z.object({ id: journalIdSchema }),
        body: journalRevisionUpsertSchema,
        response: { 200: journalRevisionSchema, 400: errorSchema, 404: errorSchema, 409: errorSchema },
      },
      preHandler: requireUser,
      onRequest: csrf,
    },
    async (request) => {
      if (request.body.entryId !== request.params.id) throw new HttpError(400, 'Revision entry id does not match the route');
      const [entry] = await db
        .select({ id: journalEntries.id })
        .from(journalEntries)
        .where(and(eq(journalEntries.id, request.params.id), eq(journalEntries.userId, request.userId!)))
        .limit(1);
      if (!entry) throw notFound();
      const [saved] = await db
        .insert(journalRevisions)
        .values({
          id: request.body.id,
          entryId: request.params.id,
          userId: request.userId!,
          recordCt: fromBase64Url(request.body.recordCt),
          formatVersion: request.body.formatVersion,
        })
        .onConflictDoNothing()
        .returning();
      if (!saved) throw new HttpError(409, 'A revision with this id already exists');
      return toRevisionWire(saved);
    },
  );

  const toTemplateWire = (row: typeof journalTemplates.$inferSelect) => ({
    id: row.id,
    nameCt: toBase64Url(row.nameCt),
    bodyCt: toBase64Url(row.bodyCt),
    formatVersion: row.formatVersion,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  });

  r.get(
    '/api/journal/templates',
    {
      schema: { response: { 200: journalTemplateListSchema } },
      preHandler: requireUser,
    },
    async (request) => {
      const rows = await db
        .select()
        .from(journalTemplates)
        .where(eq(journalTemplates.userId, request.userId!))
        .orderBy(asc(journalTemplates.createdAt));
      return { templates: rows.map(toTemplateWire) };
    },
  );

  r.post(
    '/api/journal/templates',
    {
      schema: {
        body: journalTemplateUpsertSchema,
        response: { 200: journalTemplateSchema, 409: errorSchema },
      },
      preHandler: requireUser,
      onRequest: csrf,
    },
    async (request) => {
      const [saved] = await db
        .insert(journalTemplates)
        .values({
          id: request.body.id,
          userId: request.userId!,
          nameCt: fromBase64Url(request.body.nameCt),
          bodyCt: fromBase64Url(request.body.bodyCt),
          formatVersion: request.body.formatVersion,
        })
        .onConflictDoNothing()
        .returning();
      if (!saved) throw new HttpError(409, 'A template with this id already exists');
      return toTemplateWire(saved);
    },
  );

  r.put(
    '/api/journal/templates/:id',
    {
      schema: {
        params: z.object({ id: journalIdSchema }),
        body: journalTemplateUpsertSchema,
        response: { 200: journalTemplateSchema, 400: errorSchema, 404: errorSchema, 409: errorSchema },
      },
      preHandler: requireUser,
      onRequest: csrf,
    },
    async (request) => {
      const match = Array.isArray(request.headers['if-match'])
        ? request.headers['if-match'][0]
        : request.headers['if-match'];
      const expected = Number.parseInt(String(match ?? '').replace(/"/g, ''), 10);
      if (!Number.isInteger(expected)) throw new HttpError(400, 'If-Match with the template version is required');
      const [saved] = await db
        .update(journalTemplates)
        .set({
          nameCt: fromBase64Url(request.body.nameCt),
          bodyCt: fromBase64Url(request.body.bodyCt),
          formatVersion: request.body.formatVersion,
          version: sql`${journalTemplates.version} + 1`,
          updatedAt: new Date(),
        })
        .where(and(eq(journalTemplates.id, request.params.id), eq(journalTemplates.userId, request.userId!), eq(journalTemplates.version, expected)))
        .returning();
      if (!saved) {
        const [existing] = await db
          .select({ id: journalTemplates.id })
          .from(journalTemplates)
          .where(and(eq(journalTemplates.id, request.params.id), eq(journalTemplates.userId, request.userId!)))
          .limit(1);
        if (!existing) throw notFound();
        throw new HttpError(409, 'Template changed since it was loaded');
      }
      return toTemplateWire(saved);
    },
  );

  r.delete(
    '/api/journal/templates/:id',
    {
      schema: {
        params: z.object({ id: journalIdSchema }),
        response: { 204: z.null(), 404: errorSchema },
      },
      preHandler: requireUser,
      onRequest: csrf,
    },
    async (request, reply) => {
      const rows = await db
        .delete(journalTemplates)
        .where(and(eq(journalTemplates.id, request.params.id), eq(journalTemplates.userId, request.userId!)))
        .returning({ id: journalTemplates.id });
      if (!rows.length) throw notFound();
      return reply.code(204).send(null);
    },
  );
}
