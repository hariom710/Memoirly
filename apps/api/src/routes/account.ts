import type { ZodTypeProvider } from '@fastify/type-provider-zod';
import type { FastifyInstance } from 'fastify';
import { and, asc, eq, ne } from 'drizzle-orm';
import {
  authRecordSchema,
  b64urlSchema,
  changePasswordSchema,
  exportSchema,
  vaultSchema,
} from '@memoirly/shared';
import { fromBase64Url, toBase64Url } from '@memoirly/crypto/encoding';
import { z } from 'zod/v4';
import { db } from '../db/index.js';
import { entries, journalEntries, journalTemplates, sessions, users } from '../db/schema.js';
import { requireUser } from '../plugins/require-user.js';
import { csrfUnlessBearer } from '../plugins/csrf.js';
import { getServerSetup, normalizeUsername, opaqueServer } from '../lib/opaque.js';
import { hashSessionId } from '../lib/session.js';
import { familyIdForBearer, revokeOtherBearerFamilies } from '../lib/tokens.js';

export async function accountRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get(
    '/api/account/vault',
    { schema: { response: { 200: vaultSchema } }, preHandler: requireUser },
    async (request) => {
      const [user] = await db.select().from(users).where(eq(users.id, request.userId!)).limit(1);
      if (!user) throw new Error('User missing');
      return {
        username: user.username,
        envelope: {
          kdf: user.kdfParams,
          wrappedDek: toBase64Url(user.wrappedDek),
          wrappedDekRecovery: toBase64Url(user.wrappedDekRecovery),
        },
      };
    },
  );

  r.put(
    '/api/account/password',
    {
      schema: { body: changePasswordSchema },
      preHandler: requireUser,
      onRequest: (request, reply) => csrfUnlessBearer(app, request, reply),
    },
    async (request) => {
      const userId = request.userId!;
      await db
        .update(users)
        .set({
          wrappedDek: fromBase64Url(request.body.wrappedDek),
          wrappedDekRecovery: fromBase64Url(request.body.envelope.wrappedDekRecovery),
          kdfParams: request.body.envelope.kdf,
        })
        .where(eq(users.id, userId));

      // A password change must kill stolen sessions; keep the current one so the
      // web client can finish its OPAQUE auth-record rotation on the same login.
      const currentSid = request.cookies.sid;
      if (currentSid) {
        await db
          .delete(sessions)
          .where(and(eq(sessions.userId, userId), ne(sessions.idHash, hashSessionId(currentSid))));
      } else {
        await db.delete(sessions).where(eq(sessions.userId, userId));
      }
      const authorization = request.headers.authorization;
      const bearer = typeof authorization === 'string' && authorization.startsWith('Bearer ')
        ? authorization.slice(7).trim()
        : undefined;
      await revokeOtherBearerFamilies(userId, bearer ? await familyIdForBearer(bearer) : undefined);
      return { ok: true as const };
    },
  );

  r.post(
    '/api/account/auth-record/start',
    {
      schema: {
        body: z.object({
          registrationRequest: z.string().min(1),
          kind: z.enum(['password', 'recovery']),
        }),
        response: { 200: z.object({ registrationResponse: z.string() }) },
      },
      preHandler: requireUser,
      onRequest: (request, reply) => csrfUnlessBearer(app, request, reply),
    },
    async (request) => {
      const [user] = await db.select().from(users).where(eq(users.id, request.userId!)).limit(1);
      if (!user) throw new Error('User missing');
      const identifier = request.body.kind === 'recovery'
        ? `${normalizeUsername(user.username)}:recovery`
        : normalizeUsername(user.username);
      const { registrationResponse } = opaqueServer.createRegistrationResponse({
        serverSetup: getServerSetup(),
        userIdentifier: identifier,
        registrationRequest: request.body.registrationRequest,
      });
      return { registrationResponse };
    },
  );

  r.put(
    '/api/account/auth-record',
    {
      schema: { body: authRecordSchema },
      preHandler: requireUser,
      onRequest: (request, reply) => csrfUnlessBearer(app, request, reply),
    },
    async (request) => {
      const value = fromBase64Url(request.body.registrationRecord);
      await db
        .update(users)
        .set(
          request.body.kind === 'password'
            ? { opaqueRecord: value }
            : { recoveryRecord: value },
        )
        .where(eq(users.id, request.userId!));
      return { ok: true as const };
    },
  );

  r.put(
    '/api/account/recovery',
    {
      schema: { body: z.object({ wrappedDekRecovery: b64urlSchema.min(1) }) },
      preHandler: requireUser,
      onRequest: (request, reply) => csrfUnlessBearer(app, request, reply),
    },
    async (request) => {
      await db
        .update(users)
        .set({ wrappedDekRecovery: fromBase64Url(request.body.wrappedDekRecovery) })
        .where(eq(users.id, request.userId!));
      return { ok: true as const };
    },
  );

  r.get(
    '/api/account/export',
    { schema: { response: { 200: exportSchema } }, preHandler: requireUser },
    async (request) => {
      const [user] = await db.select().from(users).where(eq(users.id, request.userId!)).limit(1);
      if (!user) throw new Error('User missing');
      const rows = await db
        .select()
        .from(entries)
        .where(eq(entries.userId, request.userId!))
        .orderBy(asc(entries.entryDate));
      const journalRows = await db
        .select()
        .from(journalEntries)
        .where(eq(journalEntries.userId, request.userId!))
        .orderBy(asc(journalEntries.entryDate));
      const templateRows = await db
        .select()
        .from(journalTemplates)
        .where(eq(journalTemplates.userId, request.userId!))
        .orderBy(asc(journalTemplates.createdAt));
      return {
        username: user.username,
        envelope: {
          kdf: user.kdfParams,
          wrappedDek: toBase64Url(user.wrappedDek),
          wrappedDekRecovery: toBase64Url(user.wrappedDekRecovery),
        },
        entries: rows.map((entry) => ({
          date: entry.entryDate,
          contentCt: toBase64Url(entry.contentCt),
          foodCt: entry.foodCt ? toBase64Url(entry.foodCt) : null,
          formatVersion: entry.formatVersion,
          version: entry.version,
          updatedAt: entry.updatedAt.toISOString(),
        })),
        journalEntries: journalRows.map((entry) => ({
          id: entry.id,
          date: entry.entryDate,
          kind: entry.kind as 'entry' | 'draft',
          recordCt: toBase64Url(entry.recordCt),
          formatVersion: entry.formatVersion,
          version: entry.version,
          createdAt: entry.createdAt.toISOString(),
          updatedAt: entry.updatedAt.toISOString(),
          deletedAt: entry.deletedAt ? entry.deletedAt.toISOString() : null,
        })),
        journalTemplates: templateRows.map((template) => ({
          id: template.id,
          nameCt: toBase64Url(template.nameCt),
          bodyCt: toBase64Url(template.bodyCt),
          formatVersion: template.formatVersion,
          version: template.version,
          createdAt: template.createdAt.toISOString(),
          updatedAt: template.updatedAt.toISOString(),
        })),
      };
    },
  );
}
