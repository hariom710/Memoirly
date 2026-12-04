import cookie from '@fastify/cookie';
import csrfProtection from '@fastify/csrf-protection';
import helmet from '@fastify/helmet';
import fastifyStatic from '@fastify/static';
import {
  serializerCompiler,
  validatorCompiler,
} from '@fastify/type-provider-zod';
import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import type { Config } from './config.js';
import { db } from './db/index.js';
import { users } from './db/schema.js';
import { HttpError } from './errors.js';
import { initOpaque, verifySetupFingerprint, assertSetupChangeAllowed, recordSetupFingerprint } from './lib/opaque.js';
import { PostgresStateStore } from './lib/state-store-postgres.js';
import { RedisStateStore } from './lib/state-store-redis.js';
import { MemoryStateStore, type StateStore } from './lib/state-store.js';
import { logger } from './logger.js';
import { accountRoutes } from './routes/account.js';
import { authRoutes } from './routes/auth.js';
import { entryRoutes } from './routes/entries.js';
import { journalRoutes } from './routes/journal.js';
import { trackerRoutes } from './routes/trackers.js';
import { capsuleRoutes } from './routes/capsules.js';
import { collectionRoutes } from './routes/collections.js';

declare module 'fastify' {
  interface FastifyInstance {
    stateStore: StateStore;
    rateLimitEnabled: boolean;
    appConfig: Config;
  }
}

export async function buildApp(config: Config): Promise<FastifyInstance> {
  const app = Fastify({ logger: false, bodyLimit: 1024 * 1024 });
  app.decorate('appConfig', config);
  logger.info(
    { event: 'trust_proxy', hops: config.trustProxyHops, trustedAddresses: config.trustedProxies.length },
    `TRUST_PROXY_HOPS=${config.trustProxyHops || config.trustedProxies.join(',') || '0'} — forwarded headers ignored when 0`,
  );
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  await app.register(cookie);
  // Explicit E2E-only mode: serve the built SPA from a test-mode API with the
  // same security headers as production. Never active when NODE_ENV=production.
  const e2eMode = process.env.MEMOIRLY_E2E_TEST_MODE === '1';
  const serveWeb = config.isProduction || e2eMode;
  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'wasm-unsafe-eval'"],
        workerSrc: ["'self'"],
        styleSrc: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
    hsts: config.isProduction || e2eMode,
  });
  await app.register(csrfProtection, {
    cookieKey: 'csrf',
    cookieOpts: {
      httpOnly: false,
      secure: config.isProduction,
      sameSite: 'strict',
      path: '/',
    },
  });
  app.decorate(
    'stateStore',
    (config.stateStore === 'postgres'
      ? new PostgresStateStore()
      : config.stateStore === 'redis'
        ? new RedisStateStore()
        : new MemoryStateStore()) as StateStore,
  );
  app.decorate('rateLimitEnabled', config.rateLimitEnabled);

  app.setErrorHandler((rawError, request, reply) => {
    const error = rawError as FastifyError & { statusCode?: number };
    const clientError =
      typeof error.statusCode === 'number' && error.statusCode >= 400 && error.statusCode < 500;
    const validation = error.code === 'FST_ERR_VALIDATION';
    const statusCode = error instanceof HttpError
      ? error.statusCode
      : clientError
        ? error.statusCode!
        : validation
          ? 400
          : 500;
    if (statusCode >= 500) logger.error({ err: error, url: request.url }, 'unhandled error');
    void reply.code(statusCode).send({
      error: statusCode >= 500 ? 'Internal server error' : error.message,
    });
  });

  await initOpaque(config.opaqueServerSetup);
  const [existingAccount] = await db.select({ id: users.id }).from(users).limit(1);
  const fingerprintKey = process.env.OPAQUE_FINGERPRINT_KEY ?? 'opaque_server_setup';
  const allowSetupChange = process.env.ALLOW_OPAQUE_SETUP_CHANGE === '1';
  const fingerprint = await verifySetupFingerprint(config.opaqueServerSetup, {
    key: fingerprintKey,
    hasExistingAccounts: !!existingAccount,
  });
  assertSetupChangeAllowed(fingerprint, config.isProduction, allowSetupChange);
  if (fingerprint.changed && allowSetupChange) {
    await recordSetupFingerprint(config.opaqueServerSetup, fingerprintKey);
  }
  await app.register(authRoutes);
  await app.register(entryRoutes);
  await app.register(journalRoutes);
  await app.register(trackerRoutes);
  await app.register(capsuleRoutes);
  await app.register(collectionRoutes);
  await app.register(accountRoutes);
  app.get('/health', async () => ({ ok: true }));

  // Test-only mode for E2E: serve the built SPA without pretending to be a
  // production deployment (rate limits stay governed by NODE_ENV != production).
  if (serveWeb) {
    await app.register(fastifyStatic, {
      root: config.webDist,
      wildcard: false,
      setHeaders: (response, filePath) => {
        void response.header(
          'Cache-Control',
          /[\\/]assets[\\/]/.test(filePath)
            ? 'public, max-age=31536000, immutable'
            : 'no-cache',
        );
      },
    });
  }

  app.setNotFoundHandler((request, reply) => {
    if (
      request.method === 'GET' &&
      !request.url.startsWith('/api/') &&
      request.url !== '/health' &&
      serveWeb
    ) {
      void reply.header('Cache-Control', 'no-cache');
      return reply.sendFile('index.html');
    }
    return reply.code(404).send({ error: 'Not found' });
  });

  return app;
}
