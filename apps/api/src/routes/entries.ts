import type { ZodTypeProvider } from '@fastify/type-provider-zod';
import type { FastifyInstance } from 'fastify';
import { and, asc, eq, gte, lte, sql } from 'drizzle-orm';
import {
  dateListSchema,
  dateSchema,
  entrySchema,
  entryUpsertSchema,
  errorSchema,
} from '@memoirly/shared';
import { fromBase64Url, toBase64Url } from '@memoirly/crypto/encoding';
import { z } from 'zod/v4';
import { db } from '../db/index.js';
import { entries } from '../db/schema.js';
import { HttpError, notFound } from '../errors.js';
import { requireUser } from '../plugins/require-user.js';
import { csrfUnlessBearer } from '../plugins/csrf.js';

function toWire(entry: typeof entries.$inferSelect) {
  return {
    date: entry.entryDate,
    contentCt: toBase64Url(entry.contentCt),
    foodCt: entry.foodCt ? toBase64Url(entry.foodCt) : null,
    formatVersion: entry.formatVersion,
    version: entry.version,
    updatedAt: entry.updatedAt.toISOString(),
  };
}

export async function entryRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get(
    '/api/entries',
    {
      schema: {
        querystring: z.object({ from: dateSchema.optional(), to: dateSchema.optional() }),
        response: { 200: dateListSchema },
      },
      preHandler: requireUser,
    },
    async (request) => {
      const { from, to } = request.query;
      const conditions = [eq(entries.userId, request.userId!)];
      if (from) conditions.push(gte(entries.entryDate, from));
      if (to) conditions.push(lte(entries.entryDate, to));

      const rows = await db
        .select({ date: entries.entryDate })
        .from(entries)
        .where(and(...conditions))
        .orderBy(asc(entries.entryDate));
      return { dates: rows.map((row) => row.date) };
    },
  );

  r.get(
    '/api/entries/:date',
    {
      schema: {
        params: z.object({ date: dateSchema }),
        response: { 200: entrySchema, 404: errorSchema },
      },
      preHandler: requireUser,
    },
    async (request) => {
      const [entry] = await db
        .select()
        .from(entries)
        .where(and(eq(entries.userId, request.userId!), eq(entries.entryDate, request.params.date)))
        .limit(1);
      if (!entry) throw notFound();
      return toWire(entry);
    },
  );

  r.put(
    '/api/entries/:date',
    {
      schema: {
        params: z.object({ date: dateSchema }),
        body: entryUpsertSchema,
        response: { 200: entrySchema, 409: errorSchema },
      },
      preHandler: requireUser,
      onRequest: (request, reply) => csrfUnlessBearer(app, request, reply),
    },
    async (request, reply) => {
      const { date } = request.params;
      const { contentCt, foodCt, formatVersion } = request.body;
      const values = {
        contentCt: fromBase64Url(contentCt),
        foodCt: foodCt === null ? null : fromBase64Url(foodCt),
        formatVersion,
        updatedAt: new Date(),
      };
      const match = request.headers['if-match'];

      if (match !== undefined) {
        const expected = Number.parseInt(String(match).replace(/"/g, ''), 10);
        if (!Number.isInteger(expected)) throw new HttpError(400, 'Invalid If-Match header');
        const [updated] = await db
          .update(entries)
          .set({ ...values, version: sql`${entries.version} + 1` })
          .where(
            and(
              eq(entries.userId, request.userId!),
              eq(entries.entryDate, date),
              eq(entries.version, expected),
            ),
          )
          .returning();
        if (!updated) throw new HttpError(409, 'Entry changed since it was loaded');
        void reply.header('ETag', String(updated.version));
        return toWire(updated);
      }

      const [saved] = await db
        .insert(entries)
        .values({
          userId: request.userId!,
          entryDate: date,
          ...values,
          version: 1,
        })
        .onConflictDoUpdate({
          target: [entries.userId, entries.entryDate],
          set: { ...values, version: sql`${entries.version} + 1` },
        })
        .returning();
      if (!saved) throw new HttpError(500, 'Save failed');
      void reply.header('ETag', String(saved.version));
      return toWire(saved);
    },
  );

  r.delete(
    '/api/entries/:date',
    {
      schema: { params: z.object({ date: dateSchema }), response: { 204: z.null() } },
      preHandler: requireUser,
      onRequest: (request, reply) => csrfUnlessBearer(app, request, reply),
    },
    async (request, reply) => {
      await db
        .delete(entries)
        .where(and(eq(entries.userId, request.userId!), eq(entries.entryDate, request.params.date)));
      return reply.code(204).send(null);
    },
  );
}
