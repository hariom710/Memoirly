import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import csrfProtection from '@fastify/csrf-protection';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import {
  serializerCompiler,
  validatorCompiler,
} from '@fastify/type-provider-zod';
import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import type { Config } from './config.js';
import { HttpError } from './errors.js';
import { initOpaque } from './lib/opaque.js';
import { logger } from './logger.js';
import { accountRoutes } from './routes/account.js';
import { authRoutes } from './routes/auth.js';
import { entryRoutes } from './routes/entries.js';

export async function buildApp(config: Config): Promise<FastifyInstance> {
  const app = Fastify({ logger: false });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  await app.register(cookie);
  await app.register(cors, { origin: config.corsOrigin, credentials: true });
  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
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
  await app.register(rateLimit, {
    global: false,
    keyGenerator: (request) => request.ip,
  });

  await initOpaque(config.opaqueServerSetup);
  await app.register(authRoutes);
  await app.register(entryRoutes);
  await app.register(accountRoutes);

  app.get('/health', async () => ({ ok: true }));

  app.setErrorHandler((rawError, request, reply) => {
    const error = rawError as FastifyError & { statusCode?: number };
    const validation = error.code === 'FST_ERR_VALIDATION' || error.statusCode === 400;
    const statusCode = error instanceof HttpError ? error.statusCode : validation ? 400 : 500;
    if (statusCode >= 500) logger.error({ err: error, url: request.url }, 'unhandled error');
    void reply.code(statusCode).send({
      error: statusCode >= 500 ? 'Internal server error' : error.message,
    });
  });

  return app;
}
