import cookie from '@fastify/cookie';
import csrfProtection from '@fastify/csrf-protection';
import helmet from '@fastify/helmet';
import fastifyStatic from '@fastify/static';
import {
  serializerCompiler,
  validatorCompiler,
} from '@fastify/type-provider-zod';
import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import { fileURLToPath } from 'node:url';
import type { Config } from './config.js';
import { HttpError } from './errors.js';
import { initOpaque } from './lib/opaque.js';
import { PostgresStateStore } from './lib/state-store-postgres.js';
import { RedisStateStore } from './lib/state-store-redis.js';
import { MemoryStateStore, type StateStore } from './lib/state-store.js';
import { logger } from './logger.js';
import { accountRoutes } from './routes/account.js';
import { authRoutes } from './routes/auth.js';
import { entryRoutes } from './routes/entries.js';

const WEB_DIST = fileURLToPath(new URL('../../web/dist', import.meta.url));

declare module 'fastify' {
  interface FastifyInstance {
    stateStore: StateStore;
    rateLimitEnabled: boolean;
  }
}

export async function buildApp(config: Config): Promise<FastifyInstance> {
  const app = Fastify({ logger: false });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  await app.register(cookie);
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
    hsts: config.isProduction,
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
    config.stateStore === 'postgres'
      ? new PostgresStateStore()
      : config.stateStore === 'redis'
        ? new RedisStateStore()
        : new MemoryStateStore(),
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
  await app.register(authRoutes);
  await app.register(entryRoutes);
  await app.register(accountRoutes);
  app.get('/health', async () => ({ ok: true }));

  if (config.isProduction) {
    await app.register(fastifyStatic, {
      root: WEB_DIST,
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
      config.isProduction &&
      request.method === 'GET' &&
      !request.url.startsWith('/api/') &&
      request.url !== '/health'
    ) {
      void reply.header('Cache-Control', 'no-cache');
      return reply.sendFile('index.html');
    }
    return reply.code(404).send({ error: 'Not found' });
  });

  return app;
}
