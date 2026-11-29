import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { HttpError } from '../errors.js';

export function authRateLimit(app: FastifyInstance) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    if (!app.rateLimitEnabled) return;
    const key = `${request.ip}:${request.routeOptions?.url ?? request.url}`;
    const result = await app.stateStore.checkRateLimit(key, 10, 60_000);
    if (!result.allowed) {
      void reply.header('Retry-After', String(result.retryAfterSeconds));
      throw new HttpError(429, 'Too Many Requests');
    }
  };
}
