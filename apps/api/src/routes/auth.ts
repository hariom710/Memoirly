import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from '@fastify/type-provider-zod';
import {
  loginFinishSchema,
  loginStartSchema,
  okSchema,
  registerFinishSchema,
  registerStartSchema,
} from '@memoirly/shared';
import { fromBase64Url, toBase64Url } from '@memoirly/crypto/encoding';
import { z } from 'zod/v4';
import { loadConfig } from '../config.js';
import { db } from '../db/index.js';
import { users } from '../db/schema.js';
import { HttpError } from '../errors.js';
import {
  getRegistrationRecord,
  getServerSetup,
  normalizeUsername,
  opaqueServer,
} from '../lib/opaque.js';
import { saveServerLoginState, takeServerLoginState } from '../lib/login-state.js';
import { assertNotLocked, clearFailures, recordFailure } from '../lib/lockout.js';
import {
  clearSessionCookie,
  hashSessionId,
  newSessionId,
  sessionExpiry,
  setSessionCookie,
} from '../lib/session.js';
import { sessions } from '../db/schema.js';

const config = loadConfig();
const authRate = { rateLimit: { max: 10, timeWindow: '1 minute' } };

export async function authRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get(
    '/api/csrf',
    { schema: { response: { 200: z.object({ token: z.string() }) } } },
    async (_request, reply) => ({ token: reply.generateCsrf() }),
  );

  r.post(
    '/api/auth/register/start',
    {
      schema: {
        body: registerStartSchema,
        response: { 200: z.object({ registrationResponse: z.string() }) },
      },
      onRequest: app.csrfProtection,
      config: authRate,
    },
    async (request) => {
      const username = normalizeUsername(request.body.username);
      const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.username, username)).limit(1);
      if (existing) throw new HttpError(409, 'Username already taken');

      const { registrationResponse } = opaqueServer.createRegistrationResponse({
        serverSetup: getServerSetup(),
        userIdentifier:
          request.body.kind === 'recovery' ? `${username}:recovery` : username,
        registrationRequest: request.body.registrationRequest,
      });
      return { registrationResponse };
    },
  );

  r.post(
    '/api/auth/register/finish',
    {
      schema: { body: registerFinishSchema, response: { 200: okSchema } },
      onRequest: app.csrfProtection,
      config: authRate,
    },
    async (request) => {
      const username = normalizeUsername(request.body.username);
      const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.username, username)).limit(1);
      if (existing) throw new HttpError(409, 'Username already taken');

      const { envelope } = request.body;
      try {
        await db.insert(users).values({
          username,
          opaqueRecord: fromBase64Url(request.body.registrationRecord),
          recoveryRecord: fromBase64Url(request.body.recoveryRecord),
          wrappedDek: fromBase64Url(envelope.wrappedDek),
          wrappedDekRecovery: fromBase64Url(envelope.wrappedDekRecovery),
          kdfParams: envelope.kdf,
        });
      } catch {
        throw new HttpError(409, 'Username already taken');
      }
      return { ok: true as const };
    },
  );

  r.post(
    '/api/auth/login/start',
    {
      schema: {
        body: loginStartSchema,
        response: { 200: z.object({ loginId: z.string().uuid(), loginResponse: z.string() }) },
      },
      onRequest: app.csrfProtection,
      config: authRate,
    },
    async (request) => {
      const username = normalizeUsername(request.body.username);
      assertNotLocked(username);
      const isRecovery = request.body.kind === 'recovery';
      const [user] = await db.select().from(users).where(eq(users.username, username)).limit(1);
      const stored = isRecovery ? user?.recoveryRecord : user?.opaqueRecord;
      const identifier = isRecovery ? `${username}:recovery` : username;
      const registrationRecord = getRegistrationRecord(stored ? toBase64Url(stored) : undefined);

      const { loginResponse, serverLoginState } = opaqueServer.startLogin({
        userIdentifier: identifier,
        registrationRecord,
        serverSetup: getServerSetup(),
        startLoginRequest: request.body.startLoginRequest,
      });
      return {
        loginId: saveServerLoginState(serverLoginState, user?.id, username),
        loginResponse,
      };
    },
  );

  r.post(
    '/api/auth/login/finish',
    {
      schema: { body: loginFinishSchema, response: { 200: okSchema } },
      onRequest: app.csrfProtection,
      config: authRate,
    },
    async (request, reply) => {
      const pending = takeServerLoginState(request.body.loginId);
      if (!pending) throw new HttpError(400, 'Login request expired');

      try {
        opaqueServer.finishLogin({
          finishLoginRequest: request.body.finishLoginRequest,
          serverLoginState: pending.state,
        });
      } catch {
        recordFailure(pending.username);
        throw new HttpError(401, 'Invalid credentials');
      }
      if (!pending.userId) {
        recordFailure(pending.username);
        throw new HttpError(401, 'Invalid credentials');
      }
      clearFailures(pending.username);

      const sid = newSessionId();
      await db.insert(sessions).values({
        idHash: hashSessionId(sid),
        userId: pending.userId,
        expiresAt: sessionExpiry(),
      });
      setSessionCookie(reply, sid, config.isProduction);
      return { ok: true as const };
    },
  );

  r.post(
    '/api/auth/logout',
    {
      schema: { response: { 200: okSchema } },
      onRequest: app.csrfProtection,
    },
    async (request, reply) => {
      const sid = request.cookies.sid;
      if (sid) await db.delete(sessions).where(eq(sessions.idHash, hashSessionId(sid)));
      clearSessionCookie(reply, config.isProduction);
      return { ok: true as const };
    },
  );
}
