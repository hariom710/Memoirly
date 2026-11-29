import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from '@fastify/type-provider-zod';
import {
  loginFinishSchema,
  loginStartSchema,
  okSchema,
  refreshSchema,
  registerFinishSchema,
  registerStartSchema,
  tokenPairSchema,
} from '@memoirly/shared';
import { fromBase64Url, toBase64Url } from '@memoirly/crypto/encoding';
import { z } from 'zod/v4';
import { loadConfig } from '../config.js';
import { db } from '../db/index.js';
import { sessions, users } from '../db/schema.js';
import { HttpError } from '../errors.js';
import { clientIp } from '../lib/client-ip.js';
import {
  getRegistrationRecord,
  getServerSetup,
  normalizeUsername,
  opaqueServer,
} from '../lib/opaque.js';
import {
  clearSessionCookie,
  hashSessionId,
  newSessionId,
  sessionExpiry,
  setSessionCookie,
} from '../lib/session.js';
import { issueTokenPair, revokeBearer, rotateRefreshToken } from '../lib/tokens.js';
import { csrfUnlessBearer, csrfUnlessNative } from '../plugins/csrf.js';
import { authRateLimit } from '../plugins/rate-limit.js';

const config = loadConfig();

export async function authRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const rateLimit = authRateLimit(app);
  const csrfNative = (request: Parameters<typeof csrfUnlessNative>[1], reply: Parameters<typeof csrfUnlessNative>[2]) =>
    csrfUnlessNative(app, request, reply);
  const csrfWeb = (request: Parameters<typeof csrfUnlessBearer>[1], reply: Parameters<typeof csrfUnlessBearer>[2]) =>
    csrfUnlessBearer(app, request, reply);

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
      onRequest: csrfNative,
      preHandler: rateLimit,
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
      onRequest: csrfNative,
      preHandler: rateLimit,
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
      onRequest: csrfNative,
      preHandler: rateLimit,
    },
    async (request, reply) => {
      const username = normalizeUsername(request.body.username);
      const ip = clientIp(request, request.server.appConfig);
      const throttle = await app.stateStore.checkLoginThrottle(username, ip);
      if (!throttle.allowed) {
        void reply.header('Retry-After', String(throttle.retryAfterSeconds));
        throw new HttpError(429, 'Too many attempts — try again later');
      }
      if (throttle.delayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, throttle.delayMs));
      }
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
      const loginId = await app.stateStore.saveLoginState(
        serverLoginState,
        user?.id,
        username,
        request.body.clientType,
        ip,
      );
      return { loginId, loginResponse };
    },
  );

  r.post(
    '/api/auth/login/finish',
    {
      schema: {
        body: loginFinishSchema,
        response: { 200: z.union([okSchema, tokenPairSchema]) },
      },
      onRequest: csrfNative,
      preHandler: rateLimit,
    },
    async (request, reply) => {
      const pending = await app.stateStore.takeLoginState(request.body.loginId);
      if (!pending) throw new HttpError(400, 'Login request expired');

      try {
        opaqueServer.finishLogin({
          finishLoginRequest: request.body.finishLoginRequest,
          serverLoginState: pending.state,
        });
      } catch {
        await app.stateStore.recordLoginFailure(pending.username, pending.ip);
        throw new HttpError(401, 'Invalid credentials');
      }
      if (!pending.userId) {
        await app.stateStore.recordLoginFailure(pending.username, pending.ip);
        throw new HttpError(401, 'Invalid credentials');
      }
      await app.stateStore.clearLoginFailures(pending.username, pending.ip);

      if (pending.clientType === 'native') return issueTokenPair(pending.userId);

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
    '/api/auth/refresh',
    {
      schema: { body: refreshSchema, response: { 200: tokenPairSchema } },
      preHandler: rateLimit,
    },
    async (request) => rotateRefreshToken(request.body.refreshToken),
  );

  r.post(
    '/api/auth/logout',
    {
      schema: { response: { 200: okSchema } },
      onRequest: csrfWeb,
    },
    async (request, reply) => {
      const authorization = request.headers.authorization;
      if (typeof authorization === 'string' && authorization.startsWith('Bearer ')) {
        await revokeBearer(authorization.slice(7).trim());
      }
      const sid = request.cookies.sid;
      if (sid) await db.delete(sessions).where(eq(sessions.idHash, hashSessionId(sid)));
      clearSessionCookie(reply, config.isProduction);
      return { ok: true as const };
    },
  );
}
